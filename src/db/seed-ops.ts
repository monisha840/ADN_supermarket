import 'dotenv/config';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  categories,
  productBatches,
  products,
  productVariants,
  promoBanners,
  purchaseOrders,
  suppliers,
} from './schema.ts';

/**
 * Dark-store operations demo data: variant ops fields (bins, GST slabs, cost prices),
 * suppliers, product batches (FEFO / expiry) and purchase orders in every status.
 *
 * Idempotent: rows are keyed by stable natural keys (supplier name, batch code, PO number).
 * Date-relative rows (expiry dates, PO dates) are refreshed on every run so "near expiry" and
 * "expected tomorrow" stay true, but only while the row is still in the status this seed gave it
 * (if an admin received a PO or cleared a batch in the UI, that row is left alone).
 *
 * Stock is NOT changed here; seed-demo.ts owns stock and the inventory ledger.
 */


function daysFromNow(days: number, hours = 6): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hours, 0, 0, 0);
  return d;
}

const GST_BY_CATEGORY: Record<string, number> = {
  Vegetables: 0,
  Fruits: 0,
  'Rice & Grains': 0,
  Dairy: 5,
  'Masala & Spices': 5,
  Groceries: 5,
  'Snacks & Beverages': 12,
  'Home Essentials': 12,
  'Personal Care': 18,
  'Cleaning Products': 18,
};

const AISLE_BY_CATEGORY: Record<string, string> = {
  Vegetables: 'A1',
  Fruits: 'A2',
  Dairy: 'B1',
  'Rice & Grains': 'C1',
  Groceries: 'C2',
  'Masala & Spices': 'D1',
  'Snacks & Beverages': 'E1',
  'Home Essentials': 'F1',
  'Personal Care': 'G1',
  'Cleaning Products': 'H1',
};

const PERISHABLE = new Set(['Vegetables', 'Fruits', 'Dairy']);

// Supplier phones use the reserved fake range 90000 03xxx.
const SUPPLIER_SPECS = [
  { name: 'Kaveri Fresh Farms LLP', contactName: 'Ramesh Natarajan', phone: '9000003001', email: 'orders@kaverifarms.example', gstin: '33AABCK4412M1Z5', categoriesSupplied: 'Vegetables, Fruits', leadTimeDays: 1, ratingTenths: 49, isActive: true },
  { name: 'Deccan Dairy Cooperative', contactName: 'Lakshmi Devi', phone: '9000003002', email: 'dispatch@deccandairy.example', gstin: '29AABCD2288P1Z2', categoriesSupplied: 'Dairy', leadTimeDays: 1, ratingTenths: 48, isActive: true },
  { name: 'Malabar Spice Traders', contactName: 'Joseph Matthew', phone: '9000003003', email: 'b2b@malabarspices.example', gstin: '32AABCM9901K1Z8', categoriesSupplied: 'Masala & Spices, Rice & Grains', leadTimeDays: 3, ratingTenths: 47, isActive: true },
  { name: 'Metro FMCG Distributors', contactName: 'Sandeep Gupta', phone: '9000003004', email: 'accounts@metrofmcg.example', gstin: '33AABCM5510R1Z1', categoriesSupplied: 'Snacks & Beverages, Groceries', leadTimeDays: 2, ratingTenths: 45, isActive: true },
  { name: 'CleanHome Essentials Pvt Ltd', contactName: 'Neha Kulkarni', phone: '9000003005', email: 'supply@cleanhome.example', gstin: '29AABCC1120E1Z9', categoriesSupplied: 'Home Essentials, Cleaning Products', leadTimeDays: 4, ratingTenths: 46, isActive: true },
  { name: 'Sri Lakshmi Personal Care Agencies', contactName: 'Venkatesh Rao', phone: '9000003006', email: 'sales@srilakshmiagencies.example', gstin: '33AABCS7781L1Z4', categoriesSupplied: 'Personal Care', leadTimeDays: 3, ratingTenths: 44, isActive: true },
  { name: 'Nilgiri Organics', contactName: 'Anitha Joseph', phone: '9000003007', email: 'hello@nilgiriorganics.example', gstin: '33AABCN3301Q1Z6', categoriesSupplied: 'Fruits, Groceries', leadTimeDays: 5, ratingTenths: 39, isActive: false },
];

// Which supplier (index into SUPPLIER_SPECS) supplies which category.
const SUPPLIER_BY_CATEGORY: Record<string, number> = {
  Vegetables: 0,
  Fruits: 0,
  Dairy: 1,
  'Masala & Spices': 2,
  'Rice & Grains': 2,
  'Snacks & Beverages': 3,
  Groceries: 3,
  'Home Essentials': 4,
  'Cleaning Products': 4,
  'Personal Care': 5,
};

// Batch specs: expiry offset in days from today. Short offsets go to perishable variants.
// status/clearance follow the same rules the Batches page uses.
const BATCH_SPECS: Array<{ offset: number; status: 'ACTIVE' | 'NEAR_EXPIRY' | 'EXPIRED' | 'CLEARED'; clearance: number; qty: number }> = [
  { offset: -2, status: 'EXPIRED', clearance: 0, qty: 30 },
  { offset: -4, status: 'EXPIRED', clearance: 0, qty: 24 },
  { offset: -1, status: 'EXPIRED', clearance: 0, qty: 40 },
  { offset: -9, status: 'CLEARED', clearance: 40, qty: 36 },
  { offset: -15, status: 'CLEARED', clearance: 30, qty: 30 },
  { offset: 0, status: 'NEAR_EXPIRY', clearance: 30, qty: 40 },
  { offset: 1, status: 'NEAR_EXPIRY', clearance: 25, qty: 30 },
  { offset: 1, status: 'NEAR_EXPIRY', clearance: 25, qty: 24 },
  { offset: 2, status: 'NEAR_EXPIRY', clearance: 20, qty: 36 },
  { offset: 2, status: 'NEAR_EXPIRY', clearance: 15, qty: 30 },
  { offset: 3, status: 'NEAR_EXPIRY', clearance: 10, qty: 48 },
  { offset: 4, status: 'ACTIVE', clearance: 0, qty: 40 },
  { offset: 5, status: 'ACTIVE', clearance: 0, qty: 30 },
  { offset: 6, status: 'ACTIVE', clearance: 0, qty: 36 },
  { offset: 7, status: 'ACTIVE', clearance: 0, qty: 50 },
  { offset: 9, status: 'ACTIVE', clearance: 0, qty: 40 },
  { offset: 12, status: 'ACTIVE', clearance: 0, qty: 60 },
  { offset: 14, status: 'ACTIVE', clearance: 0, qty: 48 },
  { offset: 30, status: 'ACTIVE', clearance: 0, qty: 60 },
  { offset: 45, status: 'ACTIVE', clearance: 0, qty: 50 },
  { offset: 60, status: 'ACTIVE', clearance: 0, qty: 72 },
  { offset: 90, status: 'ACTIVE', clearance: 0, qty: 60 },
  { offset: 120, status: 'ACTIVE', clearance: 0, qty: 80 },
  { offset: 150, status: 'ACTIVE', clearance: 0, qty: 48 },
  { offset: 180, status: 'ACTIVE', clearance: 0, qty: 100 },
  { offset: 240, status: 'ACTIVE', clearance: 0, qty: 60 },
  { offset: 300, status: 'ACTIVE', clearance: 0, qty: 72 },
  { offset: 365, status: 'ACTIVE', clearance: 0, qty: 90 },
  { offset: 420, status: 'ACTIVE', clearance: 0, qty: 60 },
  { offset: 540, status: 'ACTIVE', clearance: 0, qty: 120 },
];

// Purchase orders in every status (DRAFT | ORDERED | RECEIVED | CANCELLED).
// createdDays/expectedDays/receivedDays are offsets from today.
const DEMO_PO_SPECS: Array<{
  poNumber: string;
  supplierIdx: number;
  status: 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';
  createdDays: number;
  expectedDays: number;
  receivedDays: number | null;
  qty: number;
  notes: string;
}> = [
  { poNumber: 'PO-2026-041', supplierIdx: 0, status: 'RECEIVED', createdDays: -58, expectedDays: -57, receivedDays: -57, qty: 40, notes: 'Weekly farm produce replenishment' },
  { poNumber: 'PO-2026-042', supplierIdx: 2, status: 'RECEIVED', createdDays: -46, expectedDays: -43, receivedDays: -43, qty: 30, notes: 'Whole spice bags verified on arrival' },
  { poNumber: 'PO-2026-043', supplierIdx: 1, status: 'RECEIVED', createdDays: -33, expectedDays: -32, receivedDays: -32, qty: 48, notes: 'Chilled van delivery before 6 AM' },
  { poNumber: 'PO-2026-044', supplierIdx: 4, status: 'CANCELLED', createdDays: -28, expectedDays: -24, receivedDays: null, qty: 24, notes: 'Cancelled: supplier revised price list above agreed rate' },
  { poNumber: 'PO-2026-045', supplierIdx: 3, status: 'RECEIVED', createdDays: -21, expectedDays: -19, receivedDays: -19, qty: 36, notes: 'Festive snacks & beverages stock-up' },
  { poNumber: 'PO-2026-046', supplierIdx: 5, status: 'RECEIVED', createdDays: -12, expectedDays: -9, receivedDays: -9, qty: 24, notes: 'Personal care monthly order' },
  { poNumber: 'PO-2026-047', supplierIdx: 4, status: 'RECEIVED', createdDays: -6, expectedDays: -2, receivedDays: -2, qty: 30, notes: 'Cleaning products restock' },
  { poNumber: 'PO-2026-048', supplierIdx: 2, status: 'ORDERED', createdDays: -5, expectedDays: -1, receivedDays: null, qty: 30, notes: 'Rice & dal restock — delivery overdue, follow up with supplier' },
  { poNumber: 'PO-2026-049', supplierIdx: 0, status: 'ORDERED', createdDays: -1, expectedDays: 1, receivedDays: null, qty: 50, notes: 'Morning farm produce replenishment' },
  { poNumber: 'PO-2026-050', supplierIdx: 1, status: 'ORDERED', createdDays: -1, expectedDays: 1, receivedDays: null, qty: 60, notes: 'Milk, curd & paneer for weekend demand' },
  { poNumber: 'PO-2026-051', supplierIdx: 3, status: 'DRAFT', createdDays: 0, expectedDays: 3, receivedDays: null, qty: 36, notes: 'New Year party packs — draft, awaiting owner approval' },
  { poNumber: 'PO-2026-052', supplierIdx: 5, status: 'DRAFT', createdDays: 0, expectedDays: 4, receivedDays: null, qty: 20, notes: 'Winter skincare range trial order' },
];

async function seedOps() {
  console.log('Seeding dark-store ops: bins, GST slabs, suppliers, batches, POs, banners...');

  const ownerRow = await db.execute(sql`
    SELECT u.id FROM users u
    INNER JOIN user_roles ur ON ur.user_id = u.id
    INNER JOIN roles r ON r.id = ur.role_id
    WHERE r.code = 'OWNER_ADMIN'
    ORDER BY u.created_at ASC
    LIMIT 1
  `);
  const ownerId = (ownerRow.rows[0] as { id?: string } | undefined)?.id ?? null;

  // 1. Bin locations, GST slabs and cost prices on every variant (deterministic, idempotent)
  const variantRows = await db
    .select({
      id: productVariants.id,
      sku: productVariants.sku,
      productName: products.name,
      variantLabel: productVariants.label,
      sellingPricePaise: productVariants.sellingPricePaise,
      stockQty: productVariants.stockQty,
      isActive: productVariants.isActive,
      categoryName: categories.name,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .orderBy(asc(productVariants.sku));

  if (variantRows.length < 20) {
    throw new Error('Catalogue has too few variants. Run src/db/seed.ts first.');
  }

  for (let i = 0; i < variantRows.length; i++) {
    const v = variantRows[i];
    const aisle = AISLE_BY_CATEGORY[v.categoryName] ?? 'Z1';
    const rack = String(1 + (i % 6)).padStart(2, '0');
    const shelf = String(1 + (i % 4));
    await db
      .update(productVariants)
      .set({
        binLocation: `${aisle}-${rack}-S${shelf}`,
        gstRatePercent: GST_BY_CATEGORY[v.categoryName] ?? 5,
        costPricePaise: Math.round(v.sellingPricePaise * 0.72),
      })
      .where(eq(productVariants.id, v.id));
  }

  // 2. Suppliers (upsert by name; also normalises phones of rows created by older seeds)
  const supplierIds: string[] = [];
  for (const s of SUPPLIER_SPECS) {
    const [existing] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.name, s.name)).limit(1);
    if (existing) {
      await db.update(suppliers).set({ ...s, updatedAt: new Date() }).where(eq(suppliers.id, existing.id));
      supplierIds.push(existing.id);
    } else {
      const [inserted] = await db
        .insert(suppliers)
        .values({ ...s, createdAt: daysFromNow(-150) })
        .returning({ id: suppliers.id });
      supplierIds.push(inserted.id);
    }
  }

  // 3. Product batches (FEFO). Each batch gets its own variant.
  const active = variantRows.filter((v) => v.isActive);
  const perishable = active.filter((v) => PERISHABLE.has(v.categoryName));
  const shelfStable = active.filter((v) => !PERISHABLE.has(v.categoryName));
  let pi = 0;
  let si = 0;
  for (let i = 0; i < BATCH_SPECS.length; i++) {
    const spec = BATCH_SPECS[i];
    const pool = spec.offset <= 14 ? perishable : shelfStable;
    const idx = spec.offset <= 14 ? pi++ : si++;
    // Stride through the pool so batches spread across products
    const v = pool[(idx * 3) % pool.length];
    const batchCode = `YM-B26-${String(101 + i)}`;
    const supplierId = supplierIds[SUPPLIER_BY_CATEGORY[v.categoryName] ?? 3];
    const shelfLifeDays = spec.offset <= 14 ? 10 : 365;
    const qtyRemaining =
      spec.status === 'CLEARED'
        ? 0
        : spec.status === 'EXPIRED'
          ? Math.min(6, v.stockQty)
          : Math.max(0, Math.min(Math.round(spec.qty * 0.6), v.stockQty));
    const values = {
      variantId: v.id,
      supplierId,
      batchCode,
      qtyReceived: spec.qty,
      qtyRemaining,
      costPerUnitPaise: Math.round(v.sellingPricePaise * 0.7),
      manufacturedAt: daysFromNow(spec.offset - shelfLifeDays),
      expiryDate: daysFromNow(spec.offset, 18),
      clearanceDiscountPercent: spec.clearance,
      status: spec.status,
    };
    const [existing] = await db
      .select({ id: productBatches.id, status: productBatches.status })
      .from(productBatches)
      .where(eq(productBatches.batchCode, batchCode))
      .limit(1);
    if (!existing) {
      await db.insert(productBatches).values({ ...values, createdAt: daysFromNow(Math.min(-1, spec.offset - shelfLifeDays + 1)) });
    } else if (existing.status === spec.status) {
      await db.update(productBatches).set({ ...values, updatedAt: new Date() }).where(eq(productBatches.id, existing.id));
    }
  }

  // 4. Purchase orders in every status
  for (let i = 0; i < DEMO_PO_SPECS.length; i++) {
    const spec = DEMO_PO_SPECS[i];
    const supplierCategories = Object.entries(SUPPLIER_BY_CATEGORY)
      .filter(([, idx]) => idx === spec.supplierIdx)
      .map(([cat]) => cat);
    const pool = active.filter((v) => supplierCategories.includes(v.categoryName));
    const picked = [0, 1, 2]
      .map((k) => pool[(i * 5 + k * 7) % pool.length])
      .filter((v, k, arr) => v && arr.findIndex((x) => x.id === v.id) === k);
    const itemsJson = picked.map((v, k) => {
      const qtyOrdered = spec.qty - k * 6;
      return {
        variantId: v.id,
        sku: v.sku,
        productName: v.productName,
        variantLabel: v.variantLabel,
        qtyOrdered,
        qtyReceived: spec.status === 'RECEIVED' ? qtyOrdered : 0,
        unitCostPaise: Math.round(v.sellingPricePaise * 0.72),
      };
    });
    const totalPaise = itemsJson.reduce((acc, it) => acc + it.qtyOrdered * it.unitCostPaise, 0);
    const createdAt = daysFromNow(spec.createdDays, 5);
    const values = {
      poNumber: spec.poNumber,
      supplierId: supplierIds[spec.supplierIdx],
      status: spec.status,
      expectedDate: daysFromNow(spec.expectedDays, 1),
      receivedAt: spec.receivedDays !== null ? daysFromNow(spec.receivedDays, 1) : null,
      totalPaise,
      notes: spec.notes,
      itemsJson,
      createdByUserId: ownerId,
      createdAt,
      updatedAt: spec.receivedDays !== null ? daysFromNow(spec.receivedDays, 1) : createdAt,
    };
    const [existing] = await db
      .select({ id: purchaseOrders.id, status: purchaseOrders.status })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.poNumber, spec.poNumber))
      .limit(1);
    if (!existing) {
      await db.insert(purchaseOrders).values(values);
    } else if (existing.status === spec.status) {
      await db.update(purchaseOrders).set(values).where(eq(purchaseOrders.id, existing.id));
    }
  }

  // 5. Homepage promo banners (only when none exist, so admin edits are preserved)
  const [{ bannerCount }] = await db.select({ bannerCount: sql<number>`count(*)::int` }).from(promoBanners);
  if (bannerCount === 0) {
    await db.insert(promoBanners).values([
      {
        badge: 'Deal of the Day',
        title: 'Farm-Fresh Harvest Sale — Up to 35% Off',
        subtitle: 'Hand-picked vegetables, seasonal fruits, and chilled dairy delivered in your chosen slot.',
        ctaLabel: 'Shop Fresh Deals',
        ctaHref: '/catalog?category=vegetables',
        couponCode: 'FRESH10',
        theme: 'amber',
        sortOrder: 1,
        isActive: true,
        endsAt: daysFromNow(3),
      },
      {
        badge: 'Festive Specials',
        title: 'Christmas & Winter Pantry Offers',
        subtitle: 'Save extra on baking staples, dry fruits, masala blends, and beverage party packs.',
        ctaLabel: 'Explore Offers',
        ctaHref: '/catalog?category=snacks-beverages',
        couponCode: 'WEEKEND15',
        theme: 'crimson',
        sortOrder: 2,
        isActive: true,
        endsAt: daysFromNow(7),
      },
      {
        badge: 'Steal Deals',
        title: 'Stock Up Essentials Under ₹199',
        subtitle: 'Daily rice, dals, cooking oils, and cleaning supplies with transparent unit pricing.',
        ctaLabel: 'Browse Essentials',
        ctaHref: '/catalog?category=groceries',
        couponCode: 'WELCOME50',
        theme: 'ink',
        sortOrder: 3,
        isActive: true,
        endsAt: daysFromNow(10),
      },
      {
        badge: 'Free Express Delivery',
        title: 'Free Same-Day Slot Above ₹499',
        subtitle: 'Morning, afternoon, and evening windows backed by our 24-hour freshness guarantee.',
        ctaLabel: 'Start Shopping',
        ctaHref: '/catalog',
        couponCode: null,
        theme: 'emerald',
        sortOrder: 4,
        isActive: true,
        endsAt: null,
      },
    ]);
  }

  const finalCounts = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(suppliers),
    db.select({ c: sql<number>`count(*)::int` }).from(productBatches),
    db.select({ c: sql<number>`count(*)::int` }).from(purchaseOrders),
    db.select({ c: sql<number>`count(*)::int` }).from(promoBanners),
  ]);

  console.log('Ops seed complete:', {
    suppliers: finalCounts[0][0].c,
    batches: finalCounts[1][0].c,
    purchaseOrders: finalCounts[2][0].c,
    promoBanners: finalCounts[3][0].c,
  });
}

seedOps()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Ops seed failed:', err);
    process.exit(1);
  });
