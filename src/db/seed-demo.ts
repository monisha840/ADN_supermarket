import 'dotenv/config';
import crypto from 'node:crypto';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  addresses,
  adminActivityLogs,
  cartItems,
  carts,
  categories,
  couponRedemptions,
  coupons,
  deliveryDrivers,
  deliverySlots,
  inventoryMovements,
  notificationAttempts,
  notificationEvents,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  productImages,
  productReviews,
  products,
  productVariants,
  purchaseOrders,
  roles,
  storeSettings,
  supportTickets,
  userRoles,
  users,
  wishlists,
} from './schema.ts';
import { computeCouponDiscountPaise } from '../../shared/pricing.ts';

/**
 * YelloMart demo data: ~40 customers, ~250 orders over the last 90 days, payments, timelines,
 * drivers, coupons + redemptions, reviews, wishlists, carts, support tickets, WhatsApp
 * notification log (MOCK, never sent), admin activity log and a consistent stock ledger.
 *
 * Demo identities only: customers use `@demo.yellomart.test` emails and phones in the reserved
 * fake range 90000 00000 – 90000 09999.
 *
 * Idempotent: every run first removes the rows that belong to demo customers (their orders and
 * everything hanging off them), reverts the stock / sold-count / coupon-usage effects of those rows,
 * and then recreates the data relative to "now" from a fixed random seed. Non-demo users, the owner
 * admin and real orders are never touched.
 *
 * Nothing here calls WhatsApp / Razorpay code: notification rows are written as MOCK_LOGGED.
 */

const DEMO_DOMAIN = '@demo.yellomart.test';
const LEGACY_DEMO_DOMAIN = '@demo.yellomart.local'; // older seed versions used this domain
const DEMO_SEED_REASON = 'Demo seed ·';
const DEMO_PO_NUMBERS = Array.from({ length: 12 }, (_, i) => `PO-2026-${String(41 + i).padStart(3, '0')}`);
const OWNER_ALERT_PHONE = '9000000000'; // fake-range number used as the owner's WhatsApp in mock logs
/** Placeholder for "the ordering customer" in history rows built before user ids are known. */
const CUSTOMER_ACTOR = '__customer__';
const MOCK_MESSAGE = 'MOCK mode — WhatsApp Cloud API credentials are not configured. Message logged only, NOT delivered.';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = new Date();

// ---------------------------------------------------------------- deterministic RNG
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261225);
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const chance = (p: number) => rand() < p;
function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}
function weightedPick<T>(arr: readonly T[], weight: (t: T) => number): T {
  const total = arr.reduce((a, t) => a + weight(t), 0);
  let r = rand() * total;
  for (const t of arr) {
    r -= weight(t);
    if (r <= 0) return t;
  }
  return arr[arr.length - 1];
}
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- IST helpers
const IST_OFFSET = 330 * MIN;
function istParts(d: Date) {
  const t = new Date(d.getTime() + IST_OFFSET);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes() };
}
/** A wall-clock time in India, `dayOffset` days from today (IST). */
function istAt(dayOffset: number, hour: number, minute: number): Date {
  const p = istParts(NOW);
  return new Date(Date.UTC(p.y, p.m, p.d + dayOffset, hour, minute) - IST_OFFSET);
}
function istYmd(d: Date): string {
  const p = istParts(d);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
const minutesOfDay = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * MIN);
const maxDate = (a: Date, b: Date) => (a > b ? a : b);
const minDate = (a: Date, b: Date) => (a < b ? a : b);

function chunk<T>(arr: T[], size = 250): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ---------------------------------------------------------------- static demo specs
const AREAS = {
  annanagar: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600040', locality: 'Anna Nagar East', driver: 0 },
  kilpauk: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600010', locality: 'Kilpauk', driver: 0 },
  adyar: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600020', locality: 'Adyar', driver: 1 },
  mylapore: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600004', locality: 'Mylapore', driver: 1 },
  velachery: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600042', locality: 'Velachery', driver: 2 },
  omr: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600097', locality: 'Thoraipakkam, OMR', driver: 2 },
  tnagar: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600017', locality: 'T. Nagar', driver: 3 },
  ashoknagar: { city: 'Chennai', state: 'Tamil Nadu', postalCode: '600083', locality: 'Ashok Nagar', driver: 3 },
  indiranagar: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560038', locality: 'Indiranagar', driver: 4 },
  domlur: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560071', locality: 'Domlur', driver: 4 },
  koramangala: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560034', locality: 'Koramangala 4th Block', driver: 5 },
  hsr: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560102', locality: 'HSR Layout Sector 2', driver: 5 },
  jpnagar: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560078', locality: 'JP Nagar 6th Phase', driver: 6 },
  jayanagar: { city: 'Bengaluru', state: 'Karnataka', postalCode: '560041', locality: 'Jayanagar 4th Block', driver: 6 },
} as const;
type AreaKey = keyof typeof AREAS;

const STREETS = ['Main Road', '2nd Cross Street', '4th Avenue', 'Temple Street', 'Lake View Road', '1st Main', 'Park Street', 'Gandhi Road', '7th Cross', 'Church Road'];
const LANDMARKS = ['Near Saravana Stores', 'Opp. City Union Bank', 'Behind Ganesh Temple', 'Next to Apollo Pharmacy', 'Near Bus Depot', 'Opp. Govt. School', null, null];
const APARTMENTS = ['Flat 3B, Lotus Apartments', 'Flat 204, Green Meadows', 'House No. 12', 'Flat G2, Sai Residency', 'Villa 7, Palm Grove', 'Flat 5C, Skyline Towers', null];

// Segments: vip (frequent, high value), regular, atrisk (no orders in last 20 days),
// new (joined recently, orders only in last week), none (registered, never ordered).
type Segment = 'vip' | 'regular' | 'atrisk' | 'new' | 'none';
const CUSTOMER_SPECS: Array<[string, string, AreaKey, Segment]> = [
  ['Priya', 'Sharma', 'annanagar', 'vip'],
  ['Karthik', 'Subramanian', 'adyar', 'vip'],
  ['Ananya', 'Nair', 'indiranagar', 'vip'],
  ['Rohan', 'Mehta', 'koramangala', 'vip'],
  ['Divya', 'Krishnan', 'velachery', 'vip'],
  ['Siddharth', 'Rao', 'hsr', 'regular'],
  ['Meera', 'Iyer', 'mylapore', 'regular'],
  ['Vikram', 'Patel', 'domlur', 'regular'],
  ['Kavya', 'Reddy', 'omr', 'regular'],
  ['Arjun', 'Menon', 'jpnagar', 'regular'],
  ['Lakshmi', 'Venkatesh', 'tnagar', 'regular'],
  ['Harish', 'Gowda', 'jayanagar', 'regular'],
  ['Sneha', 'Pillai', 'kilpauk', 'regular'],
  ['Aditya', 'Kulkarni', 'indiranagar', 'regular'],
  ['Pooja', 'Bhat', 'koramangala', 'regular'],
  ['Naveen', 'Kumar', 'ashoknagar', 'regular'],
  ['Revathi', 'Sundaram', 'adyar', 'regular'],
  ['Manoj', 'Shetty', 'hsr', 'regular'],
  ['Deepika', 'Raghavan', 'annanagar', 'regular'],
  ['Sanjay', 'Hegde', 'domlur', 'regular'],
  ['Aishwarya', 'Mohan', 'velachery', 'regular'],
  ['Gautam', 'Joshi', 'jpnagar', 'regular'],
  ['Nithya', 'Balaji', 'mylapore', 'regular'],
  ['Rahul', 'Desai', 'jayanagar', 'regular'],
  ['Shruti', 'Narayan', 'omr', 'regular'],
  ['Varun', 'Chandran', 'tnagar', 'regular'],
  ['Bhavana', 'Prasad', 'koramangala', 'atrisk'],
  ['Ganesh', 'Murthy', 'kilpauk', 'atrisk'],
  ['Swathi', 'Ramesh', 'indiranagar', 'atrisk'],
  ['Prakash', 'Iyengar', 'adyar', 'atrisk'],
  ['Farah', 'Siddiqui', 'hsr', 'atrisk'],
  ['Joel', 'Fernandes', 'ashoknagar', 'atrisk'],
  ['Tanvi', 'Agarwal', 'domlur', 'new'],
  ['Ashwin', 'Raj', 'velachery', 'new'],
  ['Keerthana', 'Selvam', 'annanagar', 'new'],
  ['Nikhil', 'Bansal', 'jpnagar', 'new'],
  ['Anjali', 'Verma', 'mylapore', 'none'],
  ['Suraj', 'Nambiar', 'jayanagar', 'none'],
  ['Ishita', 'Sen', 'koramangala', 'none'],
  ['Mohammed', 'Arif', 'tnagar', 'none'],
];

// Driver phones are in the fake range 90000 02xxx. Vehicle number is the stable key.
const DRIVER_SPECS = [
  { fullName: 'Suresh Kumar', phone: '9000002001', email: 'suresh.driver@demo.yellomart.test', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-09-EV-4412', zone: 'Anna Nagar & Kilpauk', baseStatus: 'AVAILABLE', ratingTenths: 49, joinedDays: 300 },
  { fullName: 'Mahesh Babu R', phone: '9000002002', email: 'mahesh.driver@demo.yellomart.test', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-01-EV-8821', zone: 'Adyar & Mylapore', baseStatus: 'AVAILABLE', ratingTenths: 48, joinedDays: 280 },
  { fullName: 'Rajeshwari M', phone: '9000002003', email: 'raji.driver@demo.yellomart.test', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-14-EV-1029', zone: 'Velachery & OMR', baseStatus: 'AVAILABLE', ratingTenths: 49, joinedDays: 240 },
  { fullName: 'Karthikeyan P', phone: '9000002004', email: 'karthi.driver@demo.yellomart.test', vehicleType: 'BIKE', vehicleNumber: 'TN-07-BK-6630', zone: 'T. Nagar & Ashok Nagar', baseStatus: 'AVAILABLE', ratingTenths: 46, joinedDays: 150 },
  { fullName: 'Deepak Verma', phone: '9000002005', email: 'deepak.driver@demo.yellomart.test', vehicleType: 'BIKE', vehicleNumber: 'KA-01-HG-3309', zone: 'Indiranagar & Domlur', baseStatus: 'AVAILABLE', ratingTenths: 47, joinedDays: 260 },
  { fullName: 'Imran Khan', phone: '9000002006', email: 'imran.driver@demo.yellomart.test', vehicleType: 'VAN', vehicleNumber: 'KA-05-MT-7741', zone: 'Koramangala & HSR (Bulk)', baseStatus: 'AVAILABLE', ratingTenths: 46, joinedDays: 210 },
  { fullName: 'Prakash Gowda', phone: '9000002007', email: 'prakash.driver@demo.yellomart.test', vehicleType: 'BIKE', vehicleNumber: 'KA-03-JK-5520', zone: 'JP Nagar & Jayanagar', baseStatus: 'OFF_DUTY', ratingTenths: 47, joinedDays: 180 },
];
const OFF_DUTY_FALLBACK_DRIVER = 5; // Imran covers JP Nagar while Prakash is off duty

// Extra coupons so the Coupons page shows active / expired / paused promotions.
const EXTRA_COUPONS = [
  { code: 'WEEKEND15', title: '15% off weekend baskets', description: 'Save 15% up to ₹120 on orders of ₹599 or more.', discountType: 'PERCENTAGE', discountValue: 15, maxDiscountPaise: 12000, minOrderPaise: 59900, usageLimitTotal: 300, usageLimitPerUser: 4, startsDays: -60, expiresDays: 30, isActive: true },
  { code: 'DIWALI200', title: 'Diwali special — flat ₹200 off', description: 'Flat ₹200 off festive baskets above ₹999. Campaign ended.', discountType: 'FIXED', discountValue: 20000, maxDiscountPaise: null, minOrderPaise: 99900, usageLimitTotal: 200, usageLimitPerUser: 1, startsDays: -75, expiresDays: -55, isActive: false },
  { code: 'DAIRY10', title: '10% off dairy essentials', description: 'Save 10% up to ₹50 on baskets above ₹199. Paused by owner.', discountType: 'PERCENTAGE', discountValue: 10, maxDiscountPaise: 5000, minOrderPaise: 19900, usageLimitTotal: 500, usageLimitPerUser: 3, startsDays: -30, expiresDays: 60, isActive: false },
] as const;
const ORIGINAL_SEED_COUPONS = ['FRESH10', 'SAVE100', 'WELCOME50'];

const CUSTOMER_NOTES = [
  'Please ring the bell twice and leave at the door.',
  'Call before arriving, the gate is locked.',
  'Deliver to the security desk if I am not home.',
  'Please pick the ripest bananas.',
  'No plastic bags please.',
  'Use the service lift, main lift is under maintenance.',
];

const REVIEW_TEXT: Record<number, Array<[string, string]>> = {
  5: [
    ['Super fresh!', 'Arrived well within the slot and everything was fresh. Will order again.'],
    ['Excellent quality', 'Exactly as described, great packaging and the price was better than my local store.'],
    ['Value for money', 'Good quantity for the price. My family loved it.'],
    ['Highly recommend', 'Consistent quality every time I order from YelloMart.'],
  ],
  4: [
    ['Good product', 'Quality is good, packaging could be a little better.'],
    ['Pretty good', 'Fresh and tasty. Delivery was about 10 minutes late but okay.'],
    ['Nice', 'Good value. Would be great if a bigger pack was available.'],
  ],
  3: [
    ['Average', 'It is okay, nothing special. Expected slightly better quality.'],
    ['Decent', 'Product was fine but one piece was bruised.'],
  ],
  2: [['Not great', 'Quality was below what I usually get. Hoping the next batch is better.']],
  1: [['Disappointed', 'Received a damaged pack. Support replaced it, but quality control needs work.']],
};

type OrderStatusT = 'PENDING_PAYMENT' | 'PLACED' | 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
type CancelKind = 'COD_CUSTOMER' | 'COD_STORE' | 'RZP_ABANDONED' | 'RZP_REFUND';
const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: 'Awaiting Payment',
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  PACKED: 'Packed',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

// Same wording as server/services/notification.service.ts → buildNotificationText (copied, not imported,
// so this script never loads the WhatsApp sending module).
function notificationText(eventType: string, p: string[], storeName: string): string {
  const [a = '', b = '', c = ''] = p;
  if (eventType === 'ORDER_PLACED_OWNER') {
    return [`*New order received* 🛒`, ``, `Order: *${a}*`, `Customer: ${b}`, `Total: ${c}`, ``, `Open the ${storeName} admin panel to review and accept it.`].join('\n');
  }
  if (eventType === 'ORDER_CONFIRMED_CUSTOMER') {
    return [`Hi ${a}, thank you for shopping with ${storeName}! ✅`, ``, `Your order *${b}* has been placed.`, `Order total: ${c}`, ``, `We'll message you here as your order progresses.`].join('\n');
  }
  return [`Hi ${a}, an update on your ${storeName} order *${b}*:`, ``, `Status: *${c}*`, ``, `Thank you for shopping with us.`].join('\n');
}

// ---------------------------------------------------------------- types used while generating
interface Cust {
  idx: number;
  id: string;
  fullName: string;
  email: string;
  phone: string;
  segment: Segment;
  area: (typeof AREAS)[AreaKey];
  weight: number;
  addressList: Array<typeof addresses.$inferInsert & { id: string }>;
  createdAt: Date;
}
interface CatalogRow {
  productId: string;
  productName: string;
  categoryName: string;
  variantId: string;
  variantLabel: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  isDefault: boolean;
  imageUrl: string | null;
}
interface GenItem {
  id: string;
  row: CatalogRow;
  quantity: number;
}
interface HistoryEntry {
  from: string | null;
  to: string;
  at: Date;
  note: string;
  by: string | null;
}
interface GenOrder {
  id: string;
  orderNumber: string;
  cust: Cust;
  address: Cust['addressList'][number];
  method: 'COD' | 'RAZORPAY';
  status: OrderStatusT;
  cancelKind: CancelKind | null;
  createdAt: Date;
  items: GenItem[];
  subtotalMrpPaise: number;
  subtotalSellingPaise: number;
  productDiscountPaise: number;
  coupon: typeof coupons.$inferSelect | null;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  grandTotalPaise: number;
  slot: { id?: string; label: string; date: string } | null;
  driverIdx: number | null;
  history: HistoryEntry[];
  note: string | null;
  scheduledTomorrow: boolean;
}

async function seedDemo() {
  console.log('Seeding YelloMart demo data (idempotent, demo identities only)...');

  // ------------------------------------------------------------ prerequisites
  const [customerRole] = await db.select().from(roles).where(eq(roles.code, 'CUSTOMER')).limit(1);
  if (!customerRole) throw new Error('CUSTOMER role not found. Run src/db/seed.ts first.');

  const ownerRows = await db.execute(sql`
    SELECT u.id, u.full_name FROM users u
    INNER JOIN user_roles ur ON ur.user_id = u.id
    INNER JOIN roles r ON r.id = ur.role_id
    WHERE r.code = 'OWNER_ADMIN'
    ORDER BY u.created_at ASC
    LIMIT 1
  `);
  const ownerId = (ownerRows.rows[0] as { id?: string } | undefined)?.id ?? null;
  if (!ownerId) {
    console.warn('No OWNER_ADMIN user found: admin actions are recorded without an actor and the activity log is skipped.');
  }

  const [settingsRow] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  const settings = {
    storeName: settingsRow?.storeName ?? 'YelloMart',
    deliveryFeePaise: settingsRow?.deliveryFeePaise ?? 4000,
    freeDeliveryThresholdPaise: settingsRow?.freeDeliveryThresholdPaise ?? 49900,
    codMaxOrderPaise: settingsRow?.codMaxOrderPaise ?? 1000000,
  };

  const slotRows = await db.select().from(deliverySlots).where(eq(deliverySlots.isActive, true)).orderBy(asc(deliverySlots.sortOrder));
  const slots = slotRows.length
    ? slotRows.map((s) => ({ id: s.id as string | undefined, label: s.label, start: minutesOfDay(s.startTime), end: minutesOfDay(s.endTime) }))
    : [
        { id: undefined, label: 'Morning · 7:00 AM – 10:00 AM', start: 420, end: 600 },
        { id: undefined, label: 'Midday · 10:00 AM – 1:00 PM', start: 600, end: 780 },
        { id: undefined, label: 'Afternoon · 2:00 PM – 5:00 PM', start: 840, end: 1020 },
        { id: undefined, label: 'Evening · 5:00 PM – 8:30 PM', start: 1020, end: 1230 },
      ];

  const catalog: CatalogRow[] = (
    await db
      .select({
        productId: products.id,
        productName: products.name,
        categoryName: categories.name,
        variantId: productVariants.id,
        variantLabel: productVariants.label,
        sku: productVariants.sku,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        isDefault: productVariants.isDefault,
        imageUrl: productImages.url,
        productActive: products.isActive,
        variantActive: productVariants.isActive,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(productImages, sql`${productImages.productId} = ${products.id} AND ${productImages.isPrimary} = true`)
      .orderBy(asc(productVariants.sku))
  )
    .filter((r) => r.productActive && r.variantActive)
    .filter((r, i, arr) => arr.findIndex((x) => x.variantId === r.variantId) === i);
  if (catalog.length < 20) throw new Error('Catalogue has too few variants. Run src/db/seed.ts first.');

  // Sample customers have no password: they exist only as data and cannot be signed into (public repo).
  const passwordHash = null;

  await db.transaction(async (tx) => {
    // ---------------------------------------------------------- 1. cleanup of previous demo rows
    const grnReasons = DEMO_PO_NUMBERS.map((po) => `GRN received for ${po}`);
    await tx.execute(sql`CREATE TEMP TABLE _demo_users ON COMMIT DROP AS
      SELECT id FROM users WHERE email LIKE ${'%' + DEMO_DOMAIN} OR email LIKE ${'%' + LEGACY_DEMO_DOMAIN}`);
    await tx.execute(sql`CREATE TEMP TABLE _demo_orders ON COMMIT DROP AS
      SELECT id FROM orders WHERE user_id IN (SELECT id FROM _demo_users)`);
    await tx.execute(sql`CREATE TEMP TABLE _demo_moves ON COMMIT DROP AS
      SELECT id, variant_id, qty_delta FROM inventory_movements
      WHERE order_id IN (SELECT id FROM _demo_orders)
         OR (actor_user_id IS NULL AND (reason LIKE ${DEMO_SEED_REASON + '%'}
             OR reason IN (${sql.join(grnReasons.map((r) => sql`${r}`), sql`, `)})))`);
    // Revert the stock effect of every demo movement, then the sold counters and coupon usage.
    await tx.execute(sql`UPDATE product_variants v
      SET stock_qty = GREATEST(0, v.stock_qty - s.total), updated_at = now()
      FROM (SELECT variant_id, sum(qty_delta)::int AS total FROM _demo_moves GROUP BY variant_id) s
      WHERE v.id = s.variant_id`);
    await tx.execute(sql`UPDATE products p
      SET sold_count = GREATEST(0, p.sold_count - s.q)
      FROM (SELECT oi.product_id, sum(oi.quantity)::int AS q FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            WHERE o.id IN (SELECT id FROM _demo_orders) AND o.order_status <> 'CANCELLED'
            GROUP BY oi.product_id) s
      WHERE p.id = s.product_id`);
    await tx.execute(sql`UPDATE coupons c
      SET used_count = GREATEST(0, c.used_count - s.n)
      FROM (SELECT coupon_id, count(*)::int AS n FROM coupon_redemptions
            WHERE order_id IN (SELECT id FROM _demo_orders) AND status = 'APPLIED'
            GROUP BY coupon_id) s
      WHERE c.id = s.coupon_id`);
    await tx.execute(sql`DELETE FROM inventory_movements WHERE id IN (SELECT id FROM _demo_moves)`);
    await tx.execute(sql`DELETE FROM product_reviews WHERE user_id IN (SELECT id FROM _demo_users)
      OR order_item_id IN (SELECT id FROM order_items WHERE order_id IN (SELECT id FROM _demo_orders))`);
    await tx.execute(sql`DELETE FROM coupon_redemptions WHERE order_id IN (SELECT id FROM _demo_orders) OR user_id IN (SELECT id FROM _demo_users)`);
    await tx.execute(sql`DELETE FROM notification_events WHERE order_id IN (SELECT id FROM _demo_orders) OR dedupe_key LIKE 'demo-wa-%'`);
    await tx.execute(sql`DELETE FROM support_tickets WHERE user_id IN (SELECT id FROM _demo_users) OR order_id IN (SELECT id FROM _demo_orders)`);
    await tx.execute(sql`DELETE FROM admin_activity_logs WHERE after_json->>'seededDemo' = 'true'`);
    await tx.execute(sql`DELETE FROM payments WHERE order_id IN (SELECT id FROM _demo_orders)`);
    await tx.execute(sql`DELETE FROM order_status_history WHERE order_id IN (SELECT id FROM _demo_orders)`);
    await tx.execute(sql`DELETE FROM order_items WHERE order_id IN (SELECT id FROM _demo_orders)`);
    await tx.execute(sql`DELETE FROM orders WHERE id IN (SELECT id FROM _demo_orders)`);
    await tx.execute(sql`DELETE FROM wishlists WHERE user_id IN (SELECT id FROM _demo_users)`);
    await tx.execute(sql`DELETE FROM carts WHERE user_id IN (SELECT id FROM _demo_users)`);
    await tx.execute(sql`DELETE FROM addresses WHERE user_id IN (SELECT id FROM _demo_users)`);
    // Legacy demo users (old domain, real-looking phone numbers) are replaced by the new identities.
    await tx.execute(sql`DELETE FROM users WHERE email LIKE ${'%' + LEGACY_DEMO_DOMAIN}`);

    // ---------------------------------------------------------- 2. drivers (upsert by vehicle number)
    const driverIds: string[] = [];
    for (const d of DRIVER_SPECS) {
      const values = {
        fullName: d.fullName,
        phone: d.phone,
        email: d.email,
        vehicleType: d.vehicleType,
        vehicleNumber: d.vehicleNumber,
        zone: d.zone,
        status: d.baseStatus,
        isActive: true,
        ratingTenths: d.ratingTenths,
        joinedAt: new Date(NOW.getTime() - d.joinedDays * DAY),
      };
      const [existing] = await tx.select({ id: deliveryDrivers.id }).from(deliveryDrivers).where(eq(deliveryDrivers.vehicleNumber, d.vehicleNumber)).limit(1);
      if (existing) {
        await tx.update(deliveryDrivers).set({ ...values, updatedAt: NOW }).where(eq(deliveryDrivers.id, existing.id));
        driverIds.push(existing.id);
      } else {
        const [ins] = await tx.insert(deliveryDrivers).values({ ...values, createdAt: values.joinedAt }).returning({ id: deliveryDrivers.id });
        driverIds.push(ins.id);
      }
    }

    // ---------------------------------------------------------- 3. coupons
    for (const c of EXTRA_COUPONS) {
      await tx
        .insert(coupons)
        .values({
          code: c.code,
          title: c.title,
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountValue,
          maxDiscountPaise: c.maxDiscountPaise,
          minOrderPaise: c.minOrderPaise,
          usageLimitTotal: c.usageLimitTotal,
          usageLimitPerUser: c.usageLimitPerUser,
          startsAt: new Date(NOW.getTime() + c.startsDays * DAY),
          expiresAt: new Date(NOW.getTime() + c.expiresDays * DAY),
          isActive: c.isActive,
          createdBy: ownerId,
          createdAt: new Date(NOW.getTime() + (c.startsDays - 2) * DAY),
        })
        // Keep the campaign definition and its relative dates fresh; leave usage and the admin's on/off switch alone.
        .onConflictDoUpdate({
          target: coupons.code,
          set: {
            title: c.title,
            description: c.description,
            discountType: c.discountType,
            discountValue: c.discountValue,
            maxDiscountPaise: c.maxDiscountPaise,
            minOrderPaise: c.minOrderPaise,
            usageLimitTotal: c.usageLimitTotal,
            usageLimitPerUser: c.usageLimitPerUser,
            startsAt: new Date(NOW.getTime() + c.startsDays * DAY),
            expiresAt: new Date(NOW.getTime() + c.expiresDays * DAY),
            updatedAt: NOW,
          },
        });
    }
    // The catalogue seed starts its coupons "now"; backdate them so 90 days of demo orders could use them.
    await tx
      .update(coupons)
      .set({ startsAt: sql`LEAST(${coupons.startsAt}, ${new Date(NOW.getTime() - 120 * DAY)})` })
      .where(inArray(coupons.code, ORIGINAL_SEED_COUPONS));
    const couponRows = await tx.select().from(coupons);
    const usableCoupons = couponRows.filter(
      (c) => ORIGINAL_SEED_COUPONS.includes(c.code) || c.code === 'WEEKEND15' || c.code === 'DIWALI200',
    );

    // ---------------------------------------------------------- 4. customers + addresses (in memory first)
    const customers: Cust[] = CUSTOMER_SPECS.map(([first, last, areaKey, segment], idx) => {
      const area = AREAS[areaKey];
      const fullName = `${first} ${last}`;
      const email = `${first}.${last}`.toLowerCase() + DEMO_DOMAIN;
      const phone = `90000${String(1001 + idx).padStart(5, '0')}`; // 9000001001 … 9000001040
      const weight = segment === 'vip' ? 6 : segment === 'regular' ? 0.8 + rand() * 1.6 : segment === 'atrisk' ? 1.2 : segment === 'new' ? 1 : 0;
      const addressList: Cust['addressList'] = [];
      const nAddr = chance(0.4) ? 2 : 1;
      for (let a = 0; a < nAddr; a++) {
        addressList.push({
          id: crypto.randomUUID(),
          userId: '', // filled after upsert
          label: a === 0 ? 'Home' : pick(['Work', 'Parents']),
          recipientName: a === 0 ? fullName : pick([fullName, `${pick(['Lakshmi', 'Ravi', 'Suma', 'Gopal'])} ${last}`]),
          phone,
          line1: `${pick(APARTMENTS) ?? `No. ${randInt(2, 180)}`}, ${randInt(1, 40)} ${pick(STREETS)}`,
          line2: area.locality,
          landmark: pick(LANDMARKS),
          city: area.city,
          state: area.state,
          postalCode: area.postalCode,
          isDefault: a === 0,
        });
      }
      return { idx, id: '', fullName, email, phone, segment, area, weight, addressList, createdAt: NOW };
    });

    // ---------------------------------------------------------- 5. order generation (in memory)
    const existingNumbers = new Set(
      (await tx.select({ n: orders.orderNumber }).from(orders)).map((r) => r.n),
    );
    function orderNumberFor(createdAt: Date): string {
      const ymd = istYmd(createdAt).replace(/-/g, '');
      for (;;) {
        const n = `YM-${ymd}-${randInt(1000, 9999)}`;
        if (!existingNumbers.has(n)) {
          existingNumbers.add(n);
          return n;
        }
      }
    }

    // Product popularity (zipf-like) so best-seller charts have a clear shape.
    const productIds = shuffle(Array.from(new Set(catalog.map((c) => c.productId))));
    const popularity = new Map(productIds.map((id, rank) => [id, 1 / Math.pow(rank + 1, 0.75)]));
    const variantsByProduct = new Map<string, CatalogRow[]>();
    for (const row of catalog) {
      const list = variantsByProduct.get(row.productId) ?? [];
      list.push(row);
      variantsByProduct.set(row.productId, list);
    }

    function pickItems(bulky: boolean): GenItem[] {
      const lines = bulky ? randInt(4, 8) : 1 + Math.floor(Math.pow(rand(), 1.4) * 6);
      const chosen = new Map<string, GenItem>();
      let guard = 0;
      while (chosen.size < lines && guard++ < 50) {
        const productId = weightedPick(productIds, (id) => popularity.get(id) ?? 0.1);
        const variants = variantsByProduct.get(productId)!;
        const row = chance(0.65) ? (variants.find((v) => v.isDefault) ?? variants[0]) : pick(variants);
        if (chosen.has(row.variantId)) continue;
        const fresh = row.categoryName === 'Vegetables' || row.categoryName === 'Fruits';
        const quantity = fresh ? randInt(1, 3) : chance(0.7) ? 1 : randInt(2, 3);
        chosen.set(row.variantId, { id: crypto.randomUUID(), row, quantity });
      }
      return Array.from(chosen.values());
    }

    const couponUseByUser = new Map<string, number>(); // `${couponId}:${custIdx}` → APPLIED count
    const couponUseTotal = new Map<string, number>();

    function price(o: Pick<GenOrder, 'items' | 'cust' | 'createdAt' | 'status'>, tryCoupon: boolean) {
      let subtotalMrpPaise = 0;
      let subtotalSellingPaise = 0;
      for (const it of o.items) {
        subtotalMrpPaise += it.row.mrpPaise * it.quantity;
        subtotalSellingPaise += it.row.sellingPricePaise * it.quantity;
      }
      let coupon: GenOrder['coupon'] = null;
      let couponDiscountPaise = 0;
      if (tryCoupon) {
        const eligible = usableCoupons.filter((c) => {
          if (c.startsAt > o.createdAt) return false;
          if (c.expiresAt && c.expiresAt < o.createdAt) return false;
          if (subtotalSellingPaise < c.minOrderPaise) return false;
          if (c.usageLimitTotal !== null && (couponUseTotal.get(c.id) ?? 0) >= c.usageLimitTotal) return false;
          if (c.usageLimitPerUser !== null && (couponUseByUser.get(`${c.id}:${o.cust.idx}`) ?? 0) >= c.usageLimitPerUser) return false;
          return true;
        });
        if (eligible.length) {
          coupon = pick(eligible);
          couponDiscountPaise = computeCouponDiscountPaise({
            subtotalPaise: subtotalSellingPaise,
            discountType: coupon.discountType as 'PERCENTAGE' | 'FIXED',
            discountValue: coupon.discountValue,
            maxDiscountPaise: coupon.maxDiscountPaise,
          });
          if (o.status !== 'CANCELLED') {
            const k = `${coupon.id}:${o.cust.idx}`;
            couponUseByUser.set(k, (couponUseByUser.get(k) ?? 0) + 1);
            couponUseTotal.set(coupon.id, (couponUseTotal.get(coupon.id) ?? 0) + 1);
          }
        }
      }
      const afterCoupon = Math.max(0, subtotalSellingPaise - couponDiscountPaise);
      const deliveryFeePaise = afterCoupon >= settings.freeDeliveryThresholdPaise ? 0 : settings.deliveryFeePaise;
      return {
        subtotalMrpPaise,
        subtotalSellingPaise,
        productDiscountPaise: Math.max(0, subtotalMrpPaise - subtotalSellingPaise),
        coupon,
        couponDiscountPaise,
        deliveryFeePaise,
        grandTotalPaise: afterCoupon + deliveryFeePaise,
      };
    }

    function pathFor(method: 'COD' | 'RAZORPAY', status: OrderStatusT, cancelKind: CancelKind | null): OrderStatusT[] {
      if (status === 'CANCELLED') {
        switch (cancelKind) {
          case 'COD_CUSTOMER':
            return ['PLACED', 'CANCELLED'];
          case 'COD_STORE':
            return ['PLACED', 'CONFIRMED', 'CANCELLED'];
          case 'RZP_ABANDONED':
            return ['PENDING_PAYMENT', 'CANCELLED'];
          default:
            return ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'CANCELLED'];
        }
      }
      const full: OrderStatusT[] = method === 'RAZORPAY'
        ? ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED']
        : ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
      return full.slice(0, full.indexOf(status) + 1);
    }

    function buildHistory(o: GenOrder, times: Date[]): HistoryEntry[] {
      const path = pathFor(o.method, o.status, o.cancelKind);
      const driverName = o.driverIdx !== null ? DRIVER_SPECS[o.driverIdx].fullName : 'delivery partner';
      return path.map((to, i) => {
        const from = i === 0 ? null : path[i - 1];
        let note = '';
        let by: string | null = ownerId;
        switch (to) {
          case 'PENDING_PAYMENT':
            note = 'Order created, awaiting Razorpay payment';
            by = CUSTOMER_ACTOR;
            break;
          case 'PLACED':
            note = o.method === 'COD' ? 'Order placed with Cash on Delivery' : chance(0.75) ? 'Payment verified via Razorpay signature' : 'Confirmed via Razorpay webhook';
            by = CUSTOMER_ACTOR;
            break;
          case 'CONFIRMED':
            note = 'Order accepted — picking started';
            break;
          case 'PACKED':
            note = 'Packed and sealed at dispatch bay';
            break;
          case 'OUT_FOR_DELIVERY':
            note = `Handed over to ${driverName}`;
            break;
          case 'DELIVERED':
            note = o.method === 'COD' ? `Delivered by ${driverName} · cash collected` : `Delivered by ${driverName}`;
            break;
          case 'CANCELLED':
            if (o.cancelKind === 'COD_CUSTOMER') {
              note = pick(['Customer cancelled: ordered by mistake', 'Customer cancelled: no longer needed', 'Customer cancelled: will reorder with more items']);
              by = CUSTOMER_ACTOR;
            } else if (o.cancelKind === 'COD_STORE') {
              note = pick(['Item unavailable during picking — customer informed', 'Customer unreachable for address confirmation']);
            } else if (o.cancelKind === 'RZP_ABANDONED') {
              note = pick(['Payment window expired — order auto-cancelled', 'Checkout closed before payment — order auto-cancelled']);
              by = CUSTOMER_ACTOR;
            } else {
              note = pick(['Slot capacity exceeded — full refund initiated', 'Key items out of stock — full refund initiated']);
            }
            break;
        }
        return { from, to, at: times[i], note, by };
      });
    }

    function slotContaining(at: Date) {
      const p = istParts(at);
      const m = p.h * 60 + p.min;
      const inside = slots.find((s) => m >= s.start && m < s.end);
      if (inside) return { id: inside.id, label: inside.label, date: istYmd(at) };
      const next = slots.find((s) => s.start > m);
      if (next) return { id: next.id, label: next.label, date: istYmd(at) };
      return { id: slots[0].id, label: slots[0].label, date: istYmd(new Date(at.getTime() + DAY)) };
    }

    function driverFor(cust: Cust, activeNow: boolean): number {
      const d = cust.area.driver;
      if (activeNow && DRIVER_SPECS[d].baseStatus === 'OFF_DUTY') return OFF_DUTY_FALLBACK_DRIVER;
      return d;
    }

    function chooseCustomer(ageDays: number, preferIdx?: number): Cust {
      if (preferIdx !== undefined) return customers[preferIdx];
      const eligible = customers.filter((c) => {
        if (c.segment === 'none') return false;
        if (c.segment === 'atrisk') return ageDays > 20;
        if (c.segment === 'new') return ageDays <= 7;
        return true;
      });
      return weightedPick(eligible, (c) => c.weight);
    }

    const generated: GenOrder[] = [];

    function makeOrder(opts: {
      cust: Cust;
      createdAt: Date;
      method: 'COD' | 'RAZORPAY';
      status: OrderStatusT;
      cancelKind?: CancelKind | null;
      times: (path: OrderStatusT[]) => Date[];
      slot: (lastAt: Date) => GenOrder['slot'];
      activeNow?: boolean;
      scheduledTomorrow?: boolean;
    }): GenOrder {
      const bulky = opts.cust.segment === 'vip' ? chance(0.35) : chance(0.06);
      const items = pickItems(bulky);
      let method = opts.method;
      const base = {
        items,
        cust: opts.cust,
        createdAt: opts.createdAt,
        status: opts.status,
      };
      const priced = price(base, chance(0.27));
      if (method === 'COD' && settings.codMaxOrderPaise !== null && priced.grandTotalPaise > settings.codMaxOrderPaise) method = 'RAZORPAY';
      let cancelKind = opts.cancelKind ?? null;
      if (cancelKind && method === 'RAZORPAY' && cancelKind.startsWith('COD')) cancelKind = 'RZP_ABANDONED';
      if (cancelKind && method === 'COD' && cancelKind.startsWith('RZP')) cancelKind = 'COD_CUSTOMER';
      const needsDriver = opts.status === 'OUT_FOR_DELIVERY' || opts.status === 'DELIVERED';
      const address = opts.cust.addressList.length > 1 && chance(0.25) ? opts.cust.addressList[1] : opts.cust.addressList[0];
      const o: GenOrder = {
        id: crypto.randomUUID(),
        orderNumber: orderNumberFor(opts.createdAt),
        cust: opts.cust,
        address,
        method,
        status: opts.status,
        cancelKind,
        createdAt: opts.createdAt,
        items,
        ...priced,
        slot: null,
        driverIdx: needsDriver ? driverFor(opts.cust, Boolean(opts.activeNow)) : null,
        history: [],
        note: chance(0.12) ? pick(CUSTOMER_NOTES) : null,
        scheduledTomorrow: Boolean(opts.scheduledTomorrow),
      };
      const path = pathFor(o.method, o.status, o.cancelKind);
      const times = opts.times(path);
      o.history = buildHistory(o, times);
      o.slot = o.cancelKind === 'RZP_ABANDONED' ? null : opts.slot(times[times.length - 1]);
      generated.push(o);
      return o;
    }

    /** Evenly spaced steps from createdAt to `end` (used for in-flight orders). */
    const evenTimes = (start: Date, end: Date) => (path: OrderStatusT[]) =>
      path.map((_, i) => (path.length === 1 ? start : new Date(start.getTime() + ((end.getTime() - start.getTime()) * i) / (path.length - 1))));

    // 5a. Today's in-flight orders (feed the Fulfillment & SLA board)
    const todayActive: Array<{ ago: number; status: OrderStatusT; method: 'COD' | 'RAZORPAY'; driver?: boolean }> = [
      { ago: 2, status: 'PENDING_PAYMENT', method: 'RAZORPAY' },
      { ago: 4, status: 'PLACED', method: 'COD' },
      { ago: 9, status: 'PLACED', method: 'RAZORPAY' },
      { ago: 13, status: 'PLACED', method: 'COD' },
      { ago: 17, status: 'CONFIRMED', method: 'RAZORPAY' },
      { ago: 24, status: 'CONFIRMED', method: 'COD' },
      { ago: 28, status: 'PACKED', method: 'RAZORPAY', driver: true },
      { ago: 38, status: 'PACKED', method: 'COD' },
      { ago: 33, status: 'OUT_FOR_DELIVERY', method: 'COD' },
      { ago: 52, status: 'OUT_FOR_DELIVERY', method: 'RAZORPAY' },
      { ago: 68, status: 'OUT_FOR_DELIVERY', method: 'COD' },
      { ago: 96, status: 'OUT_FOR_DELIVERY', method: 'RAZORPAY' },
    ];
    // Spread the 4 out-for-delivery orders over 4 different drivers' zones.
    const ofdCustomers = [0, 7, 8, 3]; // Anna Nagar, Domlur, OMR, Koramangala
    let ofdI = 0;
    for (const spec of todayActive) {
      const createdAt = new Date(NOW.getTime() - spec.ago * MIN);
      const cust = spec.status === 'OUT_FOR_DELIVERY' ? customers[ofdCustomers[ofdI++]] : chooseCustomer(0);
      const o = makeOrder({
        cust,
        createdAt,
        method: spec.method,
        status: spec.status,
        activeNow: true,
        times: evenTimes(createdAt, new Date(NOW.getTime() - MIN)),
        slot: () => slotContaining(NOW),
      });
      if (spec.driver) o.driverIdx = driverFor(cust, true);
    }

    // 5b. Delivered + cancelled earlier today
    for (const ago of [150, 185, 240, 300, 370, 430]) {
      const createdAt = new Date(NOW.getTime() - ago * MIN);
      const deliverAt = addMin(createdAt, randInt(48, 85));
      makeOrder({
        cust: chooseCustomer(0),
        createdAt,
        method: chance(0.55) ? 'RAZORPAY' : 'COD',
        status: 'DELIVERED',
        times: evenTimes(createdAt, deliverAt),
        slot: (last) => slotContaining(last),
      });
    }
    {
      const createdAt = new Date(NOW.getTime() - 95 * MIN);
      makeOrder({
        cust: chooseCustomer(0),
        createdAt,
        method: 'COD',
        status: 'CANCELLED',
        cancelKind: 'COD_CUSTOMER',
        times: evenTimes(createdAt, addMin(createdAt, 11)),
        slot: () => slotContaining(NOW),
      });
    }

    // 5c. Orders scheduled for tomorrow's slots
    for (const [ago, status] of [[40, 'PLACED'], [90, 'PLACED'], [180, 'CONFIRMED'], [260, 'PLACED'], [370, 'CONFIRMED']] as const) {
      const createdAt = new Date(NOW.getTime() - ago * MIN);
      const slot = pick(slots.slice(0, 2));
      makeOrder({
        cust: chooseCustomer(0),
        createdAt,
        method: chance(0.5) ? 'RAZORPAY' : 'COD',
        status,
        scheduledTomorrow: true,
        times: (path) => path.map((_, i) => addMin(createdAt, i * randInt(2, 8))),
        slot: () => ({ id: slot.id, label: slot.label, date: istYmd(new Date(NOW.getTime() + DAY)) }),
      });
    }

    // 5d. Historical orders over the last 90 days (denser in recent days)
    const HISTORICAL = 250 - generated.length;
    for (let i = 0; i < HISTORICAL; i++) {
      const ageDays = 1 + Math.floor(89 * Math.pow(rand(), 2.1));
      const latestHour = ageDays === 1 ? 15 : 21;
      const hour = Math.min(latestHour, weightedPick([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], (h) => (h >= 8 && h <= 11 ? 3 : h >= 17 && h <= 20 ? 2.6 : 1)));
      const createdAt = istAt(-ageDays, hour, randInt(0, 59));
      const cust = chooseCustomer(ageDays);
      const method: 'COD' | 'RAZORPAY' = chance(0.56) ? 'RAZORPAY' : 'COD';
      const r = rand();
      const cancelKind: CancelKind | null =
        r < 0.025 ? 'COD_CUSTOMER' : r < 0.04 ? 'COD_STORE' : r < 0.065 ? 'RZP_ABANDONED' : r < 0.08 ? 'RZP_REFUND' : null;
      const status: OrderStatusT = cancelKind ? 'CANCELLED' : 'DELIVERED';

      // Delivery slot: the first slot starting ≥ 1 h after the order, same day; otherwise tomorrow morning.
      const p = istParts(createdAt);
      const orderMin = p.h * 60 + p.min;
      const sameDay = slots.filter((s) => s.start >= orderMin + 60);
      const slotChoice = sameDay.length ? pick(sameDay.slice(0, 2)) : pick(slots.slice(0, 2));
      const slotDayOffset = sameDay.length ? -ageDays : -ageDays + 1;
      const slotStart = istAt(slotDayOffset, Math.floor(slotChoice.start / 60), slotChoice.start % 60);
      const window = Math.max(30, slotChoice.end - slotChoice.start - 20);

      makeOrder({
        cust,
        createdAt,
        method,
        status,
        cancelKind,
        times: (path) => {
          const t: Date[] = [createdAt];
          if (status === 'CANCELLED') {
            const gaps: Record<CancelKind, number[]> = {
              COD_CUSTOMER: [randInt(5, 40)],
              COD_STORE: [randInt(3, 10), randInt(15, 40)],
              RZP_ABANDONED: [randInt(30, 33)],
              RZP_REFUND: [randInt(1, 3), randInt(4, 12), randInt(30, 120)],
            };
            for (const g of gaps[cancelKind!]) t.push(addMin(t[t.length - 1], g));
            return t;
          }
          let cursor = createdAt;
          if (path[0] === 'PENDING_PAYMENT') {
            cursor = addMin(cursor, randInt(1, 3));
            t.push(cursor); // PLACED
          }
          const confirmed = addMin(cursor, randInt(3, 14));
          const delivered = maxDate(addMin(slotStart, randInt(0, window)), addMin(confirmed, 45));
          const ofd = maxDate(addMin(delivered, -randInt(15, 40)), addMin(confirmed, 20));
          const packed = maxDate(minDate(addMin(ofd, -randInt(10, 60)), addMin(ofd, -5)), addMin(confirmed, 8));
          t.push(confirmed, packed, ofd, maxDate(delivered, addMin(ofd, 10)));
          return t;
        },
        slot: () => ({ id: slotChoice.id, label: slotChoice.label, date: istYmd(slotStart) }),
      });
    }

    // Every customer with a non-"none" segment gets at least one order.
    for (const c of customers) {
      if (c.segment === 'none' || generated.some((o) => o.cust.idx === c.idx)) continue;
      const candidate = generated.find(
        (o) =>
          o.status === 'DELIVERED' &&
          o.cust.segment === 'vip' &&
          !o.coupon &&
          (c.segment === 'atrisk' ? NOW.getTime() - o.createdAt.getTime() > 21 * DAY : c.segment === 'new' ? NOW.getTime() - o.createdAt.getTime() < 7 * DAY : true),
      );
      if (candidate) {
        candidate.cust = c;
        candidate.address = c.addressList[0];
        candidate.driverIdx = candidate.driverIdx !== null ? c.area.driver : null;
        candidate.history = buildHistory(candidate, candidate.history.map((h) => h.at));
      }
    }

    generated.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    // ---------------------------------------------------------- 6. upsert customers now that dates are known
    for (const c of customers) {
      const own = generated.filter((o) => o.cust.idx === c.idx);
      const first = own[0]?.createdAt;
      c.createdAt = first
        ? new Date(first.getTime() - randInt(1, 20) * DAY - randInt(0, 600) * MIN)
        : new Date(NOW.getTime() - randInt(1, 12) * DAY - randInt(0, 600) * MIN);
      const lastLoginAt = own.length ? own[own.length - 1].createdAt : addMin(c.createdAt, 5);
      const [row] = await tx
        .insert(users)
        .values({
          email: c.email,
          fullName: c.fullName,
          phone: c.phone,
          passwordHash,
          authProvider: 'local',
          isActive: true,
          lastLoginAt,
          createdAt: c.createdAt,
          updatedAt: lastLoginAt,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { fullName: c.fullName, phone: c.phone, isActive: true, lastLoginAt, createdAt: c.createdAt, updatedAt: lastLoginAt },
        })
        .returning({ id: users.id });
      c.id = row.id;
      await tx.insert(userRoles).values({ userId: c.id, roleId: customerRole.id }).onConflictDoNothing();
      for (const a of c.addressList) {
        a.userId = c.id;
        a.createdAt = c.createdAt;
        a.updatedAt = c.createdAt;
      }
    }
    await tx.insert(addresses).values(customers.flatMap((c) => c.addressList));
    // ---------------------------------------------------------- 7. orders, items, history, payments, redemptions
    const orderRows: Array<typeof orders.$inferInsert> = [];
    const itemRows: Array<typeof orderItems.$inferInsert> = [];
    const historyRows: Array<typeof orderStatusHistory.$inferInsert> = [];
    const paymentRows: Array<typeof payments.$inferInsert> = [];
    const redemptionRows: Array<typeof couponRedemptions.$inferInsert> = [];

    for (const o of generated) {
      const at = (s: string) => o.history.find((h) => h.to === s)?.at ?? null;
      const last = o.history[o.history.length - 1].at;
      const paymentStatus =
        o.method === 'COD'
          ? o.status === 'DELIVERED' ? 'COD_COLLECTED' : 'COD_PENDING'
          : o.status === 'PENDING_PAYMENT' ? 'PENDING'
          : o.cancelKind === 'RZP_ABANDONED' ? 'FAILED'
          : o.cancelKind === 'RZP_REFUND' ? 'REFUNDED'
          : 'PAID';
      const addr = o.address;
      orderRows.push({
        id: o.id,
        orderNumber: o.orderNumber,
        userId: o.cust.id,
        idempotencyKey: `demo-seed-${o.orderNumber}`,
        orderStatus: o.status,
        paymentMethod: o.method,
        paymentStatus,
        subtotalMrpPaise: o.subtotalMrpPaise,
        subtotalSellingPaise: o.subtotalSellingPaise,
        productDiscountPaise: o.productDiscountPaise,
        couponCodeSnapshot: o.coupon?.code ?? null,
        couponDiscountPaise: o.couponDiscountPaise,
        deliveryFeePaise: o.deliveryFeePaise,
        grandTotalPaise: o.grandTotalPaise,
        shippingAddressSnapshot: {
          label: addr.label,
          recipientName: addr.recipientName,
          phone: addr.phone,
          line1: addr.line1,
          line2: addr.line2 ?? null,
          landmark: addr.landmark ?? null,
          city: addr.city,
          state: addr.state,
          postalCode: addr.postalCode,
        },
        customerSnapshot: { name: o.cust.fullName, email: o.cust.email, phone: addr.phone },
        deliverySlotSnapshot: o.slot,
        customerNote: o.note,
        cancelledReason: o.status === 'CANCELLED' ? o.history[o.history.length - 1].note : null,
        assignedDriverId: o.driverIdx !== null ? driverIds[o.driverIdx] : null,
        placedAt: at('PLACED'),
        deliveredAt: at('DELIVERED'),
        cancelledAt: at('CANCELLED'),
        createdAt: o.createdAt,
        updatedAt: last,
      });
      for (const it of o.items) {
        itemRows.push({
          id: it.id,
          orderId: o.id,
          productId: it.row.productId,
          variantId: it.row.variantId,
          categoryNameSnapshot: it.row.categoryName,
          productNameSnapshot: it.row.productName,
          variantLabelSnapshot: it.row.variantLabel,
          skuSnapshot: it.row.sku,
          imageUrlSnapshot: it.row.imageUrl,
          mrpPaiseSnapshot: it.row.mrpPaise,
          unitPricePaiseSnapshot: it.row.sellingPricePaise,
          quantity: it.quantity,
          lineTotalPaise: it.row.sellingPricePaise * it.quantity,
        });
      }
      for (const h of o.history) {
        historyRows.push({ orderId: o.id, fromStatus: h.from, toStatus: h.to, note: h.note, changedByUserId: h.by === CUSTOMER_ACTOR ? o.cust.id : h.by, createdAt: h.at });
      }
      const compact = o.orderNumber.replace(/-/g, '');
      if (o.method === 'COD') {
        const collected = at('DELIVERED');
        paymentRows.push({
          orderId: o.id,
          provider: 'COD',
          amountPaise: o.grandTotalPaise,
          currency: 'INR',
          status: paymentStatus,
          verifiedVia: collected ? 'MANUAL_COD' : null,
          createdAt: o.createdAt,
          updatedAt: collected ?? o.createdAt,
        });
      } else {
        const paidAt = at('PLACED');
        const status =
          paymentStatus === 'PENDING' ? 'CREATED' : paymentStatus === 'FAILED' ? 'FAILED' : paymentStatus === 'REFUNDED' ? 'REFUNDED' : 'CAPTURED';
        const via = status === 'CREATED' || status === 'FAILED' ? null : weightedPick(['SIGNATURE', 'BOTH', 'WEBHOOK'], (v) => (v === 'SIGNATURE' ? 6 : v === 'BOTH' ? 3 : 1));
        paymentRows.push({
          orderId: o.id,
          provider: 'RAZORPAY',
          providerOrderId: `order_demo${compact}`,
          providerPaymentId: status === 'CAPTURED' || status === 'REFUNDED' ? `pay_demo${compact}` : null,
          providerSignature: status === 'CAPTURED' || status === 'REFUNDED' ? crypto.createHash('sha256').update(compact).digest('hex') : null,
          amountPaise: o.grandTotalPaise,
          currency: 'INR',
          status,
          verifiedVia: via,
          failureReason: status === 'FAILED' ? 'Payment window expired (checkout closed by customer)' : null,
          metadata:
            status === 'REFUNDED'
              ? { refundId: `rfnd_demo${compact}`, refundedAt: at('CANCELLED')?.toISOString(), refundAmountPaise: o.grandTotalPaise }
              : null,
          createdAt: o.createdAt,
          updatedAt: (status === 'REFUNDED' ? at('CANCELLED') : status === 'FAILED' ? at('CANCELLED') : paidAt) ?? o.createdAt,
        });
      }
      if (o.coupon) {
        redemptionRows.push({
          couponId: o.coupon.id,
          userId: o.cust.id,
          orderId: o.id,
          discountAppliedPaise: o.couponDiscountPaise,
          status: o.status === 'CANCELLED' ? 'RELEASED' : 'APPLIED',
          createdAt: o.createdAt,
        });
      }
    }
    for (const c of chunk(orderRows)) await tx.insert(orders).values(c);
    for (const c of chunk(itemRows)) await tx.insert(orderItems).values(c);
    for (const c of chunk(historyRows)) await tx.insert(orderStatusHistory).values(c);
    for (const c of chunk(paymentRows)) await tx.insert(payments).values(c);
    if (redemptionRows.length) await tx.insert(couponRedemptions).values(redemptionRows);

    // Coupon used_count and product sold_count follow the same deltas the checkout writes.
    const appliedByCoupon = new Map<string, number>();
    for (const r of redemptionRows) if (r.status === 'APPLIED') appliedByCoupon.set(r.couponId, (appliedByCoupon.get(r.couponId) ?? 0) + 1);
    for (const [couponId, n] of appliedByCoupon) {
      await tx.update(coupons).set({ usedCount: sql`${coupons.usedCount} + ${n}` }).where(eq(coupons.id, couponId));
    }
    const soldByProduct = new Map<string, number>();
    for (const o of generated) {
      if (o.status === 'CANCELLED') continue;
      for (const it of o.items) soldByProduct.set(it.row.productId, (soldByProduct.get(it.row.productId) ?? 0) + it.quantity);
    }
    for (const [productId, q] of soldByProduct) {
      await tx.update(products).set({ soldCount: sql`${products.soldCount} + ${q}` }).where(eq(products.id, productId));
    }

    // ---------------------------------------------------------- 8. stock ledger (inventory movements)
    const variantState = await tx
      .select({ id: productVariants.id, stockQty: productVariants.stockQty, lowStockThreshold: productVariants.lowStockThreshold, isActive: productVariants.isActive })
      .from(productVariants)
      .orderBy(asc(productVariants.sku));
    type Ev = { at: Date; delta: number; type: string; orderId: string | null; actor: string | null; reason: string };
    const events = new Map<string, Ev[]>();
    const pushEv = (variantId: string, ev: Ev) => {
      const list = events.get(variantId) ?? [];
      list.push(ev);
      events.set(variantId, list);
    };
    for (const o of generated) {
      const cancelled = o.history.find((h) => h.to === 'CANCELLED');
      for (const it of o.items) {
        pushEv(it.row.variantId, { at: o.createdAt, delta: -it.quantity, type: 'ORDER_DEDUCTION', orderId: o.id, actor: o.cust.id, reason: `Order ${o.orderNumber}` });
        if (cancelled) {
          pushEv(it.row.variantId, { at: cancelled.at, delta: it.quantity, type: 'ORDER_CANCELLATION_RESTOCK', orderId: o.id, actor: cancelled.by === CUSTOMER_ACTOR ? o.cust.id : cancelled.by, reason: `Cancelled ${o.orderNumber}` });
        }
      }
    }
    // GRN restocks for the demo POs that are RECEIVED (same reason text the real GRN endpoint writes).
    const remainingGrnReasons = new Set(
      (await tx.select({ reason: inventoryMovements.reason }).from(inventoryMovements).where(inArray(inventoryMovements.reason, grnReasons))).map((r) => r.reason),
    );
    const receivedPos = await tx.select().from(purchaseOrders).where(inArray(purchaseOrders.poNumber, DEMO_PO_NUMBERS));
    for (const po of receivedPos) {
      if (po.status !== 'RECEIVED' || !po.receivedAt) continue;
      const reason = `GRN received for ${po.poNumber}`;
      if (remainingGrnReasons.has(reason)) continue; // already received for real through the admin UI
      for (const it of po.itemsJson) {
        pushEv(it.variantId, { at: po.receivedAt, delta: it.qtyOrdered, type: 'RESTOCK', orderId: null, actor: null, reason });
      }
    }

    // Final stock targets: unchanged for most variants, deliberately low / zero for a handful
    // so the Low-stock and Demand pages have something to show.
    const activeVariants = variantState.filter((v) => v.isActive);
    const lowTargets = new Map<string, number>();
    const lowCandidates = shuffle(activeVariants.filter((v) => v.stockQty > v.lowStockThreshold)).slice(0, 12);
    [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach((target, i) => {
      const v = lowCandidates[i];
      if (v) lowTargets.set(v.id, Math.min(target, v.lowStockThreshold));
    });

    const movementRows: Array<typeof inventoryMovements.$inferInsert> = [];
    const openingAt = new Date(NOW.getTime() - 92 * DAY);
    for (const v of variantState) {
      const evs = (events.get(v.id) ?? []).sort((a, b) => a.at.getTime() - b.at.getTime());
      const target = lowTargets.get(v.id) ?? v.stockQty;
      if (!evs.length && target === v.stockQty) continue;
      const net = evs.reduce((a, e) => a + e.delta, 0);
      let opening = target - v.stockQty - net;
      // Never let the running balance go negative.
      let running = v.stockQty + opening;
      let minRunning = running;
      for (const e of evs) {
        running += e.delta;
        minRunning = Math.min(minRunning, running);
      }
      if (minRunning < 0) opening += -minRunning;
      let qty = v.stockQty;
      if (opening !== 0) {
        qty += opening;
        movementRows.push({
          variantId: v.id,
          orderId: null,
          actorUserId: null,
          movementType: opening > 0 ? 'RESTOCK' : 'ADMIN_ADJUSTMENT',
          qtyDelta: opening,
          qtyAfter: qty,
          reason: opening > 0 ? `${DEMO_SEED_REASON} opening stock received from suppliers` : `${DEMO_SEED_REASON} cycle-count correction`,
          createdAt: openingAt,
        });
      }
      for (const e of evs) {
        qty += e.delta;
        movementRows.push({ variantId: v.id, orderId: e.orderId, actorUserId: e.actor, movementType: e.type, qtyDelta: e.delta, qtyAfter: qty, reason: e.reason, createdAt: e.at });
      }
      await tx.update(productVariants).set({ stockQty: qty, updatedAt: NOW }).where(eq(productVariants.id, v.id));
    }
    for (const c of chunk(movementRows, 400)) await tx.insert(inventoryMovements).values(c);

    // Batches can't hold more than the shelf does.
    await tx.execute(sql`UPDATE product_batches b SET qty_remaining = LEAST(b.qty_remaining, v.stock_qty)
      FROM product_variants v WHERE v.id = b.variant_id AND b.batch_code LIKE 'YM-B26-%'`);

    // ---------------------------------------------------------- 9. drivers: status + completed deliveries
    await tx.execute(sql`UPDATE delivery_drivers d SET
        completed_deliveries = (SELECT count(*)::int FROM orders o WHERE o.assigned_driver_id = d.id AND o.order_status = 'DELIVERED'),
        status = CASE WHEN EXISTS (SELECT 1 FROM orders o WHERE o.assigned_driver_id = d.id AND o.order_status = 'OUT_FOR_DELIVERY')
                      THEN 'ON_DELIVERY' ELSE d.status END
      WHERE d.id IN (${sql.join(driverIds.map((id) => sql`${id}`), sql`, `)})`);

    // ---------------------------------------------------------- 10. support tickets
    const delivered = generated.filter((o) => o.status === 'DELIVERED');
    const recentDelivered = delivered.filter((o) => NOW.getTime() - o.createdAt.getTime() < 6 * DAY);
    const olderDelivered = delivered.filter((o) => NOW.getTime() - o.createdAt.getTime() >= 6 * DAY);
    const ticketRows: Array<typeof supportTickets.$inferInsert> = [];
    const ticketEvents: Array<{ at: Date; action: string; ticketNumber: string; status: string; refund?: number | null }> = [];
    let tn = 0;
    type TSpec = { type: string; status: string; priority: string; topic: string; resolution: string; desc: string; refund?: 'item' | 'none'; recent: boolean; noOrder?: boolean };
    const TICKETS: TSpec[] = [
      { type: 'COMPLAINT', status: 'OPEN', priority: 'URGENT', topic: 'Order Missing or Delayed', resolution: 'Support Callback', desc: 'Evening slot order arrived 35 minutes past the promised window.', recent: true },
      { type: 'COMPLAINT', status: 'OPEN', priority: 'HIGH', topic: 'Damaged / Wrong Item', resolution: 'Instant Replacement', desc: 'Received toned milk instead of full cream milk.', recent: true },
      { type: 'COMPLAINT', status: 'IN_PROGRESS', priority: 'HIGH', topic: 'Order Missing or Delayed', resolution: 'Instant Replacement', desc: 'One item missing from the packed bag.', recent: true },
      { type: 'COMPLAINT', status: 'IN_PROGRESS', priority: 'NORMAL', topic: 'Delivery Partner Behaviour', resolution: 'Support Callback', desc: 'Rider did not wait at the gate and left the bag with the neighbour.', recent: true },
      { type: 'COMPLAINT', status: 'RESOLVED', priority: 'NORMAL', topic: 'Damaged / Wrong Item', resolution: 'Instant Replacement', desc: 'Outer milk carton was dented. Rider dropped off a fresh pack.', recent: false },
      { type: 'COMPLAINT', status: 'RESOLVED', priority: 'HIGH', topic: 'Quality Issue', resolution: 'Instant Replacement', desc: 'Tomatoes were overripe. Replacement delivered in the next slot.', recent: false },
      { type: 'COMPLAINT', status: 'CLOSED', priority: 'LOW', topic: 'Packaging Feedback', resolution: 'Support Callback', desc: 'Too many paper bags used for a small order.', recent: false },
      { type: 'COMPLAINT', status: 'CLOSED', priority: 'NORMAL', topic: 'Order Missing or Delayed', resolution: 'Store Credit / Coupon', desc: 'Delivery delayed due to rain; apology coupon shared.', recent: false },
      { type: 'REFUND', status: 'OPEN', priority: 'HIGH', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', desc: 'One box of strawberries had bruised pieces on delivery. Requesting a refund.', refund: 'item', recent: true },
      { type: 'REFUND', status: 'OPEN', priority: 'NORMAL', topic: 'Request Refund / Replacement', resolution: 'Store Credit / Coupon', desc: 'Coriander bunch was wilted. Store credit is fine.', refund: 'item', recent: true },
      { type: 'REFUND', status: 'IN_PROGRESS', priority: 'HIGH', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', desc: 'Paneer pack was past its best-before date.', refund: 'item', recent: true },
      { type: 'REFUND', status: 'REFUNDED', priority: 'HIGH', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', desc: 'Received 500 g pack instead of 1 kg. Difference refunded.', refund: 'item', recent: false },
      { type: 'REFUND', status: 'REFUNDED', priority: 'NORMAL', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', desc: 'Damaged spice pouch seal on arrival; refund settled via UPI.', refund: 'item', recent: false },
      { type: 'REFUND', status: 'REFUNDED', priority: 'NORMAL', topic: 'Item Refund', resolution: 'Original Payment Method', desc: 'Leaking detergent bottle — item refunded from the order screen.', refund: 'item', recent: false },
      { type: 'REFUND', status: 'REFUNDED', priority: 'HIGH', topic: 'Item Refund', resolution: 'Store Credit / Cash', desc: 'Eggs cracked in transit — item refunded from the order screen.', refund: 'item', recent: false },
      { type: 'REFUND', status: 'CLOSED', priority: 'LOW', topic: 'Request Refund / Replacement', resolution: 'Support Callback', desc: 'Requested refund for change of mind after opening — not eligible as per policy.', refund: 'item', recent: false },
      { type: 'QUERY', status: 'OPEN', priority: 'NORMAL', topic: 'Payment & Coupon Query', resolution: 'Support Callback', desc: 'Can WEEKEND15 be combined with free delivery?', recent: true, noOrder: true },
      { type: 'QUERY', status: 'OPEN', priority: 'LOW', topic: 'Delivery Slots', resolution: 'Support Callback', desc: 'Do you deliver before 7 AM on Sundays?', recent: true, noOrder: true },
      { type: 'QUERY', status: 'IN_PROGRESS', priority: 'NORMAL', topic: 'Payment & Coupon Query', resolution: 'Support Callback', desc: 'Payment was debited twice on UPI — please check.', recent: true },
      { type: 'QUERY', status: 'RESOLVED', priority: 'NORMAL', topic: 'Invoice / GST', resolution: 'Support Callback', desc: 'Need a GST invoice copy for last week\'s bulk pantry purchase.', recent: false },
      { type: 'QUERY', status: 'RESOLVED', priority: 'LOW', topic: 'Payment & Coupon Query', resolution: 'Support Callback', desc: 'Why was the delivery fee charged on my order?', recent: false },
      { type: 'QUERY', status: 'CLOSED', priority: 'LOW', topic: 'Product Information', resolution: 'Support Callback', desc: 'Is the cold-pressed groundnut oil filtered or unfiltered?', recent: false, noOrder: true },
      { type: 'SUPPORT', status: 'OPEN', priority: 'NORMAL', topic: 'Account & Login', resolution: 'Support Callback', desc: 'Unable to update my mobile number in the profile.', recent: true, noOrder: true },
      { type: 'SUPPORT', status: 'IN_PROGRESS', priority: 'LOW', topic: 'General Store Help', resolution: 'Support Callback', desc: 'Please stock cold-pressed sesame oil in 1 L glass bottles.', recent: true, noOrder: true },
      { type: 'SUPPORT', status: 'IN_PROGRESS', priority: 'NORMAL', topic: 'Address Change', resolution: 'Support Callback', desc: 'Moved to a new flat in the same building — please update my default address.', recent: true, noOrder: true },
      { type: 'SUPPORT', status: 'RESOLVED', priority: 'LOW', topic: 'General Store Help', resolution: 'Support Callback', desc: 'How do I save multiple delivery addresses?', recent: false, noOrder: true },
      { type: 'SUPPORT', status: 'CLOSED', priority: 'LOW', topic: 'Account & Login', resolution: 'Support Callback', desc: 'Password reset email not received (found in spam).', recent: false, noOrder: true },
      { type: 'SUPPORT', status: 'CLOSED', priority: 'NORMAL', topic: 'General Store Help', resolution: 'Support Callback', desc: 'Requested bulk order quote for an office pantry.', recent: false, noOrder: true },
    ];
    const usedTicketOrders = new Set<string>();
    for (const spec of TICKETS) {
      const pool = (spec.recent ? recentDelivered : olderDelivered).filter((o) => !usedTicketOrders.has(o.id));
      const order = pool.length ? pick(pool) : pick(delivered);
      usedTicketOrders.add(order.id);
      const cust = order.cust;
      const base = spec.noOrder ? new Date(NOW.getTime() - (spec.recent ? randInt(1, 72) : randInt(96, 1200)) * HOUR) : (order.history[order.history.length - 1].at);
      const createdAt = minDate(addMin(base, randInt(20, 26 * 60)), addMin(NOW, -randInt(15, 90)));
      const closed = ['RESOLVED', 'REFUNDED', 'CLOSED'].includes(spec.status);
      const resolvedAt = closed ? minDate(addMin(createdAt, randInt(45, 30 * 60)), addMin(NOW, -5)) : null;
      let refundAmountPaise: number | null = null;
      let topic = spec.topic;
      if (spec.refund === 'item') {
        const item = pick(order.items);
        refundAmountPaise = item.row.sellingPricePaise * Math.min(item.quantity, 1 + (chance(0.3) ? 1 : 0));
        if (spec.topic === 'Item Refund') topic = `Item Refund: ${item.row.productName} (${item.row.variantLabel})`;
      }
      const isItemRefund = spec.topic === 'Item Refund';
      const ticketNumber = isItemRefund ? `YM-REF-${5201 + tn}` : `YM-SUP-${6101 + tn}-${String(101 + tn * 7).slice(-3)}`;
      tn++;
      ticketRows.push({
        ticketNumber,
        userId: cust.id,
        orderId: spec.noOrder ? null : order.id,
        orderNumber: spec.noOrder ? null : order.orderNumber,
        customerName: cust.fullName,
        customerEmail: cust.email,
        customerPhone: cust.phone,
        type: spec.type,
        topic,
        resolution: spec.resolution,
        refundAmountPaise,
        description: spec.desc,
        priority: spec.priority,
        status: spec.status,
        adminNote: isItemRefund
          ? `Issued directly from Order ${order.orderNumber}`
          : spec.status === 'REFUNDED'
            ? 'Verified with packing team; refund processed.'
            : spec.status === 'RESOLVED'
              ? 'Resolved with the customer over call.'
              : spec.status === 'CLOSED'
                ? 'Closed after customer confirmation.'
                : spec.status === 'IN_PROGRESS'
                  ? 'Checking with the dispatch team.'
                  : null,
        resolvedAt,
        createdAt,
        updatedAt: resolvedAt ?? createdAt,
      });
      if (resolvedAt) {
        ticketEvents.push({
          at: resolvedAt,
          action: isItemRefund ? 'PARTIAL_REFUND_ISSUED' : spec.status === 'REFUNDED' ? 'REFUND_APPROVED' : 'SUPPORT_TICKET_UPDATED',
          ticketNumber,
          status: spec.status,
          refund: refundAmountPaise,
        });
      }
    }
    // Store-cancelled prepaid orders: full refund tickets
    for (const o of generated.filter((g) => g.cancelKind === 'RZP_REFUND')) {
      const cancelledAt = o.history[o.history.length - 1].at;
      const ticketNumber = `YM-REF-${5201 + tn++}`;
      const resolvedAt = minDate(addMin(cancelledAt, randInt(10, 90)), addMin(NOW, -5));
      ticketRows.push({
        ticketNumber,
        userId: o.cust.id,
        orderId: o.id,
        orderNumber: o.orderNumber,
        customerName: o.cust.fullName,
        customerEmail: o.cust.email,
        customerPhone: o.cust.phone,
        type: 'REFUND',
        topic: 'Order cancelled by store — full refund',
        resolution: 'Original Payment Method',
        refundAmountPaise: o.grandTotalPaise,
        description: `Prepaid order ${o.orderNumber} was cancelled by the store. Full amount refunded to the original payment method.`,
        priority: 'HIGH',
        status: 'REFUNDED',
        adminNote: `Razorpay refund rfnd_demo${o.orderNumber.replace(/-/g, '')} processed.`,
        resolvedAt,
        createdAt: addMin(cancelledAt, 1),
        updatedAt: resolvedAt,
      });
      ticketEvents.push({ at: resolvedAt, action: 'REFUND_APPROVED', ticketNumber, status: 'REFUNDED', refund: o.grandTotalPaise });
    }
    await tx.insert(supportTickets).values(ticketRows).onConflictDoNothing({ target: supportTickets.ticketNumber });

    // ---------------------------------------------------------- 11. reviews (verified purchasers only)
    const reviewRows: Array<typeof productReviews.$inferInsert> = [];
    for (const o of delivered) {
      const deliveredAt = o.history[o.history.length - 1].at;
      for (const it of o.items) {
        if (!chance(0.2)) continue;
        const rating = weightedPick([5, 4, 3, 2, 1], (r) => ({ 5: 45, 4: 32, 3: 13, 2: 6, 1: 4 })[r]!);
        const [title, comment] = pick(REVIEW_TEXT[rating]);
        const createdAt = minDate(addMin(deliveredAt, randInt(60, 72 * 60)), addMin(NOW, -randInt(5, 60)));
        reviewRows.push({ productId: it.row.productId, userId: o.cust.id, orderItemId: it.id, rating, title, comment, isPublished: !(rating === 1 && chance(0.5)), createdAt });
      }
    }
    for (const c of chunk(reviewRows)) await tx.insert(productReviews).values(c);

    // ---------------------------------------------------------- 12. wishlists
    const wishlistRows: Array<typeof wishlists.$inferInsert> = [];
    for (const c of customers) {
      if (!chance(0.75)) continue;
      const n = randInt(2, 6);
      const chosen = new Set<string>();
      while (chosen.size < n) chosen.add(weightedPick(productIds, (id) => popularity.get(id) ?? 0.1));
      for (const productId of chosen) {
        const createdAt = new Date(c.createdAt.getTime() + rand() * (NOW.getTime() - c.createdAt.getTime()));
        wishlistRows.push({ userId: c.id, productId, createdAt });
      }
    }
    await tx.insert(wishlists).values(wishlistRows).onConflictDoNothing();

    // ---------------------------------------------------------- 13. carts (abandoned + active)
    const cartCustomers = shuffle(customers.filter((c) => c.segment !== 'vip')).slice(0, 10);
    const idleHours = [3, 5, 8, 14, 22, 30, 46, 70, 0.3, 0.6];
    for (let i = 0; i < cartCustomers.length; i++) {
      const c = cartCustomers[i];
      const updatedAt = new Date(NOW.getTime() - idleHours[i] * HOUR);
      const [cart] = await tx
        .insert(carts)
        .values({ userId: c.id, couponCode: i === 1 ? 'WELCOME50' : i === 4 ? 'FRESH10' : null, updatedAt })
        .returning({ id: carts.id });
      const items = pickItems(false).slice(0, randInt(1, 4));
      await tx.insert(cartItems).values(
        items.map((it) => ({ cartId: cart.id, variantId: it.row.variantId, quantity: Math.min(3, it.quantity), createdAt: updatedAt, updatedAt })),
      );
    }

    // ---------------------------------------------------------- 14. WhatsApp notification log (MOCK, never sent)
    const eventRows: Array<typeof notificationEvents.$inferInsert & { id: string }> = [];
    const attemptRows: Array<typeof notificationAttempts.$inferInsert> = [];
    const notifSince = NOW.getTime() - 10 * DAY;
    for (const o of generated) {
      if (o.createdAt.getTime() < notifSince || o.cancelKind === 'RZP_ABANDONED') continue;
      const total = formatINR(o.grandTotalPaise);
      for (const h of o.history) {
        if (h.to === 'PENDING_PAYMENT') continue;
        const evs: Array<{ type: string; phone: string; template: string; dedupe: string; params: string[] }> = [];
        if (h.to === 'PLACED') {
          evs.push({ type: 'ORDER_PLACED_OWNER', phone: OWNER_ALERT_PHONE, template: 'order_new_owner', dedupe: `ORDER_PLACED_OWNER:${o.id}`, params: [o.orderNumber, o.cust.fullName, total] });
          evs.push({ type: 'ORDER_CONFIRMED_CUSTOMER', phone: o.address.phone, template: 'order_confirmation_customer', dedupe: `ORDER_CONFIRMED_CUSTOMER:${o.id}`, params: [o.cust.fullName, o.orderNumber, total] });
        } else {
          evs.push({ type: 'ORDER_STATUS_UPDATED_CUSTOMER', phone: o.address.phone, template: 'order_status_update_customer', dedupe: `ORDER_STATUS_UPDATED_CUSTOMER:${o.id}:${h.to}`, params: [o.cust.fullName, o.orderNumber, STATUS_LABEL[h.to]] });
        }
        for (const e of evs) {
          const id = crypto.randomUUID();
          const at = addMin(h.at, 0.2);
          const failed = chance(0.04);
          const error = failed ? 'Recipient phone number is missing or invalid.' : MOCK_MESSAGE;
          eventRows.push({
            id,
            orderId: o.id,
            channel: 'WHATSAPP',
            adapterMode: 'MOCK',
            eventType: e.type,
            recipientPhone: e.phone,
            templateName: e.template,
            templatePayload: { bodyParameters: e.params, text: notificationText(e.type, e.params, settings.storeName) },
            dedupeKey: e.dedupe,
            status: failed ? 'FAILED' : 'MOCK_LOGGED',
            attemptCount: 1,
            lastError: error,
            sentAt: null,
            createdAt: at,
            updatedAt: addMin(at, 0.1),
          });
          attemptRows.push({ notificationEventId: id, attemptNumber: 1, adapterMode: 'MOCK', httpStatus: failed ? null : 200, providerMessageId: null, success: false, errorMessage: error, createdAt: addMin(at, 0.1) });
        }
      }
    }
    for (const c of chunk(eventRows)) await tx.insert(notificationEvents).values(c).onConflictDoNothing({ target: notificationEvents.dedupeKey });
    const insertedEventIds = new Set(
      (await tx.select({ id: notificationEvents.id }).from(notificationEvents).where(inArray(notificationEvents.id, eventRows.map((e) => e.id)))).map((r) => r.id),
    );
    const attemptsToInsert = attemptRows.filter((a) => insertedEventIds.has(a.notificationEventId));
    for (const c of chunk(attemptsToInsert)) await tx.insert(notificationAttempts).values(c);

    // ---------------------------------------------------------- 15. admin activity log (needs an owner to attribute to)
    let activityCount = 0;
    if (ownerId) {
      const logs: Array<typeof adminActivityLogs.$inferInsert> = [];
      const add = (at: Date, action: string, entityType: string, entityId: string | null, afterJson: Record<string, unknown>, beforeJson: Record<string, unknown> | null = null) => {
        if (at > NOW) return;
        logs.push({ actorUserId: ownerId, action, entityType, entityId, beforeJson, afterJson: { ...afterJson, seededDemo: true }, createdAt: at });
      };
      // Daily owner logins over the last 3 weeks
      for (let d = 21; d >= 0; d--) add(istAt(-d, 8, randInt(0, 40)), 'ADMIN_LOGIN', 'auth', ownerId, { method: 'password' });
      // Order operations: every admin step for the last 7 days, a sample for older days
      for (const o of generated) {
        const recent = NOW.getTime() - o.createdAt.getTime() < 7 * DAY;
        if (!recent && !chance(0.08)) continue;
        for (const h of o.history) {
          if (h.by !== ownerId || !h.from) continue;
          if (h.to === 'OUT_FOR_DELIVERY' && o.driverIdx !== null) {
            add(addMin(h.at, -1), 'ORDER_DRIVER_ASSIGNED', 'order', o.id, { assignedDriverId: driverIds[o.driverIdx], driverName: DRIVER_SPECS[o.driverIdx].fullName, orderNumber: o.orderNumber }, { assignedDriverId: null });
          }
          add(h.at, 'ORDER_STATUS_UPDATED', 'order', o.id, { status: h.to, note: h.note }, { status: h.from });
          if (h.to === 'DELIVERED' && o.method === 'COD') {
            add(addMin(h.at, randInt(20, 240)), 'COD_PAYMENT_COLLECTED', 'order', o.id, { paymentStatus: 'COD_COLLECTED' }, { paymentStatus: 'COD_PENDING' });
          }
        }
      }
      for (const t of ticketEvents) {
        add(t.at, t.action, t.action === 'PARTIAL_REFUND_ISSUED' ? 'order' : 'support_ticket', t.ticketNumber, { ticketNumber: t.ticketNumber, status: t.status, refundAmountPaise: t.refund ?? null });
      }
      for (const po of receivedPos) {
        add(po.createdAt, 'PO_CREATED', 'purchase_order', po.id, { poNumber: po.poNumber, totalPaise: po.totalPaise, itemsCount: po.itemsJson.length });
        if (po.status === 'RECEIVED' && po.receivedAt) add(po.receivedAt, 'PO_GRN_RECEIVED', 'purchase_order', po.id, { poNumber: po.poNumber, itemsCount: po.itemsJson.length });
      }
      DRIVER_SPECS.forEach((d, i) => add(new Date(NOW.getTime() - d.joinedDays * DAY), 'DRIVER_ADDED', 'delivery_driver', driverIds[i], { fullName: d.fullName, zone: d.zone }));
      for (const c of couponRows.filter((c) => EXTRA_COUPONS.some((e) => e.code === c.code))) {
        add(c.createdAt, 'COUPON_CREATED', 'coupon', c.id, { code: c.code, discountType: c.discountType, discountValue: c.discountValue });
      }
      for (const [variantId, target] of lowTargets) {
        if (target === 0) add(new Date(NOW.getTime() - randInt(2, 30) * HOUR), 'VARIANT_OPS_UPDATED', 'variant', variantId, { note: 'Marked out of stock after cycle count', stockQty: 0 });
      }
      add(new Date(NOW.getTime() - 40 * DAY), 'SETTINGS_UPDATED', 'store_settings', '1', { freeDeliveryThresholdPaise: settings.freeDeliveryThresholdPaise, deliveryFeePaise: settings.deliveryFeePaise });
      add(new Date(NOW.getTime() - 26 * DAY), 'PRODUCTS_BULK_IMPORTED', 'product_bulk_import', null, { filename: 'weekly-price-update.xlsx', created: 0, updated: 18, skipped: 1 });
      add(new Date(NOW.getTime() - 9 * DAY), 'BANNER_UPDATED', 'promo_banner', null, { title: 'Christmas & Winter Pantry Offers', isActive: true });
      for (const c of chunk(logs)) await tx.insert(adminActivityLogs).values(c);
      activityCount = logs.length;
    }

    console.log('Demo rows written:', {
      customers: customers.length,
      orders: orderRows.length,
      orderItems: itemRows.length,
      statusHistory: historyRows.length,
      payments: paymentRows.length,
      couponRedemptions: redemptionRows.length,
      inventoryMovements: movementRows.length,
      supportTickets: ticketRows.length,
      reviews: reviewRows.length,
      wishlists: wishlistRows.length,
      carts: cartCustomers.length,
      notificationEvents: eventRows.length,
      activityLogs: activityCount,
    });
  });
}

seedDemo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  });
