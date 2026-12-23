import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminActivityLogs,
  categories,
  deliveryDrivers,
  notificationEvents,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  products,
  productVariants,
  roles,
  supportTickets,
  userRoles,
  users,
} from './schema.ts';
import { hashPassword } from '../../server/utils/crypto.ts';

function daysAgo(days: number, hoursOffset = 10): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hoursOffset, Math.floor(Math.random() * 55), 0, 0);
  return d;
}

async function seedDemo() {
  console.log('Seeding YelloMart demo analytics data (idempotent)...');

  // 1. Ensure CUSTOMER role exists
  const [customerRole] = await db.select().from(roles).where(eq(roles.code, 'CUSTOMER')).limit(1);
  if (!customerRole) {
    throw new Error('CUSTOMER role not found. Run main seed.ts first.');
  }

  // Find owner admin user for activity log attribution
  const ownerRows = await db.execute(sql`
    SELECT u.id, u.email, u.full_name
    FROM users u
    INNER JOIN user_roles ur ON ur.user_id = u.id
    INNER JOIN roles r ON r.id = ur.role_id
    WHERE r.code = 'OWNER_ADMIN'
    LIMIT 1
  `);
  const ownerUserId =
    (ownerRows.rows[0] as { id?: string } | undefined)?.id ??
    (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

  // 2. Seed 10 demo customers
  const demoCustomersSpec = [
    { fullName: 'Priya Sharma', email: 'priya.sharma@demo.yellomart.local', phone: '+91 98401 11223', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600040', line1: '14 Anna Nagar East' },
    { fullName: 'Karthik Subramanian', email: 'karthik.s@demo.yellomart.local', phone: '+91 98402 22334', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600020', line1: '28 Adyar Main Road' },
    { fullName: 'Ananya Nair', email: 'ananya.nair@demo.yellomart.local', phone: '+91 98403 33445', city: 'Bengaluru', state: 'Karnataka', postalCode: '560038', line1: '77 Indiranagar 100ft Rd' },
    { fullName: 'Rohan Mehta', email: 'rohan.mehta@demo.yellomart.local', phone: '+91 98404 44556', city: 'Bengaluru', state: 'Karnataka', postalCode: '560034', line1: '9 Koramangala 4th Block' },
    { fullName: 'Divya Krishnan', email: 'divya.k@demo.yellomart.local', phone: '+91 98405 55667', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600042', line1: '52 Velachery Bypass Rd' },
    { fullName: 'Siddharth Rao', email: 'siddharth.rao@demo.yellomart.local', phone: '+91 98406 66778', city: 'Bengaluru', state: 'Karnataka', postalCode: '560102', line1: '19 HSR Layout Sector 2' },
    { fullName: 'Meera Iyer', email: 'meera.iyer@demo.yellomart.local', phone: '+91 98407 77889', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600004', line1: '8 Mylapore Tank Street' },
    { fullName: 'Vikram Patel', email: 'vikram.patel@demo.yellomart.local', phone: '+91 98408 88990', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', line1: '31 Residency Road' },
    { fullName: 'Kavya Reddy', email: 'kavya.reddy@demo.yellomart.local', phone: '+91 98409 99001', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600097', line1: '104 Thoraipakkam OMR' },
    { fullName: 'Arjun Menon', email: 'arjun.menon@demo.yellomart.local', phone: '+91 98410 10112', city: 'Bengaluru', state: 'Karnataka', postalCode: '560078', line1: '62 JP Nagar 6th Phase' },
  ];

  const demoPasswordHash = await hashPassword('Demo@YelloMart2026!');
  const customerRecords: Array<(typeof demoCustomersSpec)[number] & { id: string }> = [];

  for (let i = 0; i < demoCustomersSpec.length; i++) {
    const spec = demoCustomersSpec[i];
    const [existing] = await db.select().from(users).where(eq(users.email, spec.email)).limit(1);
    let userId = existing?.id;
    if (!userId) {
      const [inserted] = await db
        .insert(users)
        .values({
          email: spec.email,
          fullName: spec.fullName,
          phone: spec.phone,
          passwordHash: demoPasswordHash,
          authProvider: 'local',
          isActive: true,
          createdAt: daysAgo(29 - i * 2, 9),
        })
        .returning({ id: users.id });
      userId = inserted.id;
      await db.insert(userRoles).values({ userId, roleId: customerRole.id }).onConflictDoNothing();
    }
    customerRecords.push({ ...spec, id: userId });
  }

  // 3. Seed 6 delivery drivers
  const driversSpec = [
    { fullName: 'Suresh Kumar', phone: '+91 97901 40101', email: 'suresh.driver@yellomart.local', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-09-EV-4412', zone: 'Anna Nagar & Kilpauk', status: 'ON_DELIVERY', completedDeliveries: 184, ratingTenths: 49 },
    { fullName: 'Mahesh Babu R', phone: '+91 97901 40102', email: 'mahesh.driver@yellomart.local', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-01-EV-8821', zone: 'Adyar & Mylapore', status: 'AVAILABLE', completedDeliveries: 142, ratingTenths: 48 },
    { fullName: 'Deepak Verma', phone: '+91 97901 40103', email: 'deepak.driver@yellomart.local', vehicleType: 'BIKE', vehicleNumber: 'KA-01-HG-3309', zone: 'Indiranagar & Domlur', status: 'ON_DELIVERY', completedDeliveries: 126, ratingTenths: 47 },
    { fullName: 'Rajeshwari M', phone: '+91 97901 40104', email: 'raji.driver@yellomart.local', vehicleType: 'EV_SCOOTER', vehicleNumber: 'TN-14-EV-1029', zone: 'Velachery & OMR', status: 'AVAILABLE', completedDeliveries: 96, ratingTenths: 49 },
    { fullName: 'Imran Khan', phone: '+91 97901 40105', email: 'imran.driver@yellomart.local', vehicleType: 'VAN', vehicleNumber: 'KA-05-MT-7741', zone: 'Koramangala & HSR (Bulk)', status: 'AVAILABLE', completedDeliveries: 68, ratingTenths: 46 },
    { fullName: 'Prakash Gowda', phone: '+91 97901 40106', email: 'prakash.driver@yellomart.local', vehicleType: 'BIKE', vehicleNumber: 'KA-03-JK-5520', zone: 'JP Nagar & Jayanagar', status: 'OFF_DUTY', completedDeliveries: 38, ratingTenths: 47 },
  ];

  const driverIds: string[] = [];
  for (const d of driversSpec) {
    const [existing] = await db
      .select({ id: deliveryDrivers.id })
      .from(deliveryDrivers)
      .where(eq(deliveryDrivers.vehicleNumber, d.vehicleNumber))
      .limit(1);
    if (existing) {
      driverIds.push(existing.id);
    } else {
      const [inserted] = await db
        .insert(deliveryDrivers)
        .values({ ...d, isActive: true, joinedAt: daysAgo(45, 8) })
        .returning({ id: deliveryDrivers.id });
      driverIds.push(inserted.id);
    }
  }

  // 4. Load real catalog variants for order snapshots
  const catalogRows = await db
    .select({
      productId: products.id,
      productName: products.name,
      categoryName: categories.name,
      variantId: productVariants.id,
      variantLabel: productVariants.label,
      sku: productVariants.sku,
      mrpPaise: productVariants.mrpPaise,
      sellingPricePaise: productVariants.sellingPricePaise,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id));

  if (catalogRows.length < 5) {
    throw new Error('Catalog has too few variants. Run main seed.ts first.');
  }

  // 5. Seed 36 realistic orders across the last 28 days (heavier in last 14 days)
  const dayDistribution = [
    0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13,
    15, 17, 19, 21, 23, 25, 27, 28,
  ];
  const orderRefs: Array<{ id: string; orderNumber: string; grandTotalPaise: number; customer: (typeof customerRecords)[number]; status: string }> = [];

  for (let i = 0; i < dayDistribution.length; i++) {
    const orderNumber = `YM-DEMO-${String(1001 + i)}`;
    const [existingOrder] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, grandTotalPaise: orders.grandTotalPaise, orderStatus: orders.orderStatus })
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    const cust = customerRecords[i % customerRecords.length];
    if (existingOrder) {
      orderRefs.push({
        id: existingOrder.id,
        orderNumber: existingOrder.orderNumber,
        grandTotalPaise: existingOrder.grandTotalPaise,
        customer: cust,
        status: existingOrder.orderStatus,
      });
      continue;
    }

    const ageDays = dayDistribution[i];
    const createdAt = daysAgo(ageDays, 8 + (i % 11));
    const isCancelled = i === 18 || i === 31;
    let status = 'DELIVERED';
    if (isCancelled) status = 'CANCELLED';
    else if (i === 0) status = 'PLACED';
    else if (i === 1) status = 'CONFIRMED';
    else if (i === 2) status = 'PACKED';
    else if (i === 3 || i === 4) status = 'OUT_FOR_DELIVERY';

    const paymentMethod = i % 3 === 0 ? 'COD' : 'RAZORPAY';
    const paymentStatus = isCancelled
      ? 'FAILED'
      : paymentMethod === 'RAZORPAY'
        ? 'CAPTURED'
        : status === 'DELIVERED'
          ? 'COD_COLLECTED'
          : 'COD_PENDING';

    // Pick 2 to 5 distinct catalog variants deterministically
    const itemCount = 2 + (i % 4);
    const chosen = [];
    for (let k = 0; k < itemCount; k++) {
      chosen.push(catalogRows[(i * 7 + k * 13) % catalogRows.length]);
    }

    let subtotalMrpPaise = 0;
    let subtotalSellingPaise = 0;
    const itemInserts = chosen.map((c, k) => {
      const qty = 1 + ((i + k) % 3);
      subtotalMrpPaise += c.mrpPaise * qty;
      subtotalSellingPaise += c.sellingPricePaise * qty;
      return {
        productId: c.productId,
        variantId: c.variantId,
        categoryNameSnapshot: c.categoryName,
        productNameSnapshot: c.productName,
        variantLabelSnapshot: c.variantLabel,
        skuSnapshot: c.sku,
        mrpPaiseSnapshot: c.mrpPaise,
        unitPricePaiseSnapshot: c.sellingPricePaise,
        quantity: qty,
        lineTotalPaise: c.sellingPricePaise * qty,
      };
    });

    const productDiscountPaise = Math.max(0, subtotalMrpPaise - subtotalSellingPaise);
    const applyCoupon = i % 4 === 0 && subtotalSellingPaise >= 40000;
    const couponCodeSnapshot = applyCoupon ? (i % 8 === 0 ? 'SAVE10' : 'WELCOME50') : null;
    const couponDiscountPaise = applyCoupon
      ? i % 8 === 0
        ? Math.min(10000, Math.round(subtotalSellingPaise * 0.1))
        : 5000
      : 0;
    const deliveryFeePaise = subtotalSellingPaise >= 49900 ? 0 : 4000;
    const grandTotalPaise = Math.max(0, subtotalSellingPaise - couponDiscountPaise + deliveryFeePaise);
    const assignedDriverId =
      status === 'DELIVERED' || status === 'OUT_FOR_DELIVERY'
        ? driverIds[i % driverIds.length]
        : null;

    const [createdOrder] = await db
      .insert(orders)
      .values({
        orderNumber,
        userId: cust.id,
        idempotencyKey: `demo-seed-${orderNumber}`,
        orderStatus: status,
        paymentMethod,
        paymentStatus,
        subtotalMrpPaise,
        subtotalSellingPaise,
        productDiscountPaise,
        couponCodeSnapshot,
        couponDiscountPaise,
        deliveryFeePaise,
        grandTotalPaise,
        shippingAddressSnapshot: {
          label: i % 2 === 0 ? 'Home' : 'Work',
          recipientName: cust.fullName,
          phone: cust.phone,
          line1: cust.line1,
          city: cust.city,
          state: cust.state,
          postalCode: cust.postalCode,
        },
        customerSnapshot: {
          name: cust.fullName,
          email: cust.email,
          phone: cust.phone,
        },
        deliverySlotSnapshot: {
          label: i % 2 === 0 ? 'Morning Express (8–11 AM)' : 'Evening Fresh (5–8 PM)',
          date: createdAt.toISOString().slice(0, 10),
        },
        customerNote: i % 5 === 0 ? 'Please ring bell twice and leave near porch.' : null,
        cancelledReason: isCancelled ? 'Customer requested reschedule' : null,
        assignedDriverId,
        placedAt: createdAt,
        deliveredAt: status === 'DELIVERED' ? new Date(createdAt.getTime() + 45 * 60 * 1000) : null,
        cancelledAt: isCancelled ? new Date(createdAt.getTime() + 15 * 60 * 1000) : null,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    await db.insert(orderItems).values(itemInserts.map((it) => ({ ...it, orderId: createdOrder.id })));
    await db.insert(payments).values({
      orderId: createdOrder.id,
      provider: paymentMethod,
      providerOrderId: paymentMethod === 'RAZORPAY' ? `demo_rzp_ord_${orderNumber}` : null,
      providerPaymentId: paymentMethod === 'RAZORPAY' ? `demo_rzp_pay_${orderNumber}` : null,
      amountPaise: grandTotalPaise,
      currency: 'INR',
      status: paymentStatus,
      verifiedVia: paymentMethod === 'COD' ? 'MANUAL_COD' : 'DEMO_SEED',
      createdAt,
      updatedAt: createdAt,
    });
    await db.insert(orderStatusHistory).values([
      { orderId: createdOrder.id, fromStatus: null, toStatus: 'PLACED', note: 'Order received', createdAt },
      ...(status !== 'PLACED'
        ? [{ orderId: createdOrder.id, fromStatus: 'PLACED', toStatus: status, note: `Demo status: ${status}`, createdAt: new Date(createdAt.getTime() + 20 * 60 * 1000) }]
        : []),
    ]);

    orderRefs.push({
      id: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      grandTotalPaise,
      customer: cust,
      status,
    });
  }

  // 6. Seed 10 support tickets (refunds, complaints, queries, support)
  const ticketsSpec = [
    { num: 'YM-SUP-2001', type: 'REFUND', priority: 'HIGH', status: 'OPEN', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', refundAmountPaise: 14900, desc: 'One box of strawberries had bruised pieces on delivery. Requesting a quick refund.' },
    { num: 'YM-SUP-2002', type: 'COMPLAINT', priority: 'URGENT', status: 'IN_PROGRESS', topic: 'Order Missing or Delayed', resolution: 'Support Callback', refundAmountPaise: null, desc: 'Evening slot order arrived 35 minutes past the promised window.' },
    { num: 'YM-SUP-2003', type: 'REFUND', priority: 'HIGH', status: 'REFUNDED', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', refundAmountPaise: 22000, desc: 'Received 500 g packet instead of 1 kg pack of rice. Difference refunded.' },
    { num: 'YM-SUP-2004', type: 'QUERY', priority: 'NORMAL', status: 'OPEN', topic: 'Payment & Coupon Query', resolution: 'Support Callback', refundAmountPaise: null, desc: 'Could you confirm whether SAVE10 applies on dairy combo orders?' },
    { num: 'YM-SUP-2005', type: 'COMPLAINT', priority: 'NORMAL', status: 'RESOLVED', topic: 'Request Refund / Replacement', resolution: 'Instant Replacement', refundAmountPaise: null, desc: 'Outer milk carton was slightly dented. Rider dropped off a fresh pack.' },
    { num: 'YM-SUP-2006', type: 'SUPPORT', priority: 'LOW', status: 'CLOSED', topic: 'General Store Help', resolution: 'Support Callback', refundAmountPaise: null, desc: 'Please stock cold-pressed sesame oil in 1L glass bottles.' },
    { num: 'YM-SUP-2007', type: 'REFUND', priority: 'HIGH', status: 'OPEN', topic: 'Request Refund / Replacement', resolution: 'Store Credit / Coupon', refundAmountPaise: 8500, desc: 'Coriander bunch was wilted. Would appreciate store credit.' },
    { num: 'YM-SUP-2008', type: 'QUERY', priority: 'NORMAL', status: 'RESOLVED', topic: 'Payment & Coupon Query', resolution: 'Support Callback', refundAmountPaise: null, desc: 'Need GST invoice copy for bulk pantry purchase last week.' },
    { num: 'YM-SUP-2009', type: 'COMPLAINT', priority: 'HIGH', status: 'IN_PROGRESS', topic: 'Order Missing or Delayed', resolution: 'Instant Replacement', refundAmountPaise: null, desc: 'Missing 1 unit of Greek yogurt from packed bag.' },
    { num: 'YM-SUP-2010', type: 'REFUND', priority: 'NORMAL', status: 'REFUNDED', topic: 'Request Refund / Replacement', resolution: 'Refund to Original Method / Cash', refundAmountPaise: 12000, desc: 'Damaged spice pouch seal on arrival; refund settled via UPI.' },
  ];

  for (let i = 0; i < ticketsSpec.length; i++) {
    const tk = ticketsSpec[i];
    const [existing] = await db.select({ id: supportTickets.id }).from(supportTickets).where(eq(supportTickets.ticketNumber, tk.num)).limit(1);
    if (existing) continue;
    const ref = orderRefs[i % orderRefs.length];
    const createdAt = daysAgo(i, 11);
    await db.insert(supportTickets).values({
      ticketNumber: tk.num,
      userId: ref.customer.id,
      orderId: tk.type === 'SUPPORT' ? null : ref.id,
      orderNumber: tk.type === 'SUPPORT' ? null : ref.orderNumber,
      customerName: ref.customer.fullName,
      customerEmail: ref.customer.email,
      customerPhone: ref.customer.phone,
      type: tk.type,
      topic: tk.topic,
      resolution: tk.resolution,
      refundAmountPaise: tk.refundAmountPaise,
      description: tk.desc,
      priority: tk.priority,
      status: tk.status,
      adminNote: tk.status === 'REFUNDED' || tk.status === 'RESOLVED' ? 'Verified with packing team and closed.' : null,
      resolvedAt: ['RESOLVED', 'REFUNDED', 'CLOSED'].includes(tk.status) ? new Date(createdAt.getTime() + 2 * 60 * 60 * 1000) : null,
      createdAt,
      updatedAt: createdAt,
    });
  }

  // 7. Seed 12 WhatsApp mock notification events
  for (let i = 0; i < 12; i++) {
    const ref = orderRefs[i % orderRefs.length];
    const dedupeKey = `demo-wa-${ref.orderNumber}-${i}`;
    await db
      .insert(notificationEvents)
      .values({
        orderId: ref.id,
        channel: 'WHATSAPP',
        adapterMode: 'MOCK',
        eventType: i % 2 === 0 ? 'ORDER_PLACED_OWNER' : 'ORDER_CONFIRMED_CUSTOMER',
        recipientPhone: i % 2 === 0 ? '+91 98765 43210' : ref.customer.phone,
        templateName: i % 2 === 0 ? 'owner_new_order_alert' : 'customer_order_update',
        templatePayload: { orderNumber: ref.orderNumber, customer: ref.customer.fullName, totalPaise: ref.grandTotalPaise },
        dedupeKey,
        status: 'MOCK_LOGGED',
        attemptCount: 1,
        createdAt: daysAgo(Math.min(i, 12), 12),
        updatedAt: daysAgo(Math.min(i, 12), 12),
      })
      .onConflictDoNothing();
  }

  // 8. Seed 16 realistic Admin Activity Log entries (only if none exist yet for demo)
  if (ownerUserId) {
    const [{ cnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(adminActivityLogs);
    if (cnt === 0) {
      const activityEntries = [
        { action: 'OWNER_ADMIN_CLAIMED', entityType: 'user', entityId: ownerUserId, afterJson: { note: 'Owner dashboard initialized' }, days: 14 },
        { action: 'ADMIN_LOGIN', entityType: 'user', entityId: ownerUserId, afterJson: { email: 'owner@adn.com' }, days: 13 },
        { action: 'SETTINGS_UPDATED', entityType: 'store_settings', entityId: '1', afterJson: { freeDeliveryThresholdRupees: 499 }, days: 12 },
        { action: 'COUPON_CREATED', entityType: 'coupon', entityId: 'SAVE10', afterJson: { code: 'SAVE10', discountType: 'PERCENTAGE' }, days: 11 },
        { action: 'DRIVER_ADDED', entityType: 'delivery_driver', entityId: driverIds[0] ?? null, afterJson: { fullName: 'Suresh Kumar', zone: 'Anna Nagar & Kilpauk' }, days: 10 },
        { action: 'DRIVER_ADDED', entityType: 'delivery_driver', entityId: driverIds[1] ?? null, afterJson: { fullName: 'Mahesh Babu R', zone: 'Adyar & Mylapore' }, days: 9 },
        { action: 'STOCK_ADJUSTED', entityType: 'variant', entityId: catalogRows[0].variantId, beforeJson: { stockQty: 12 }, afterJson: { stockQty: 40, reason: 'Weekly supplier restock' }, days: 8 },
        { action: 'DELIVERY_SLOT_UPDATED', entityType: 'delivery_slot', entityId: 'morning', afterJson: { label: 'Morning Express (8–11 AM)' }, days: 7 },
        { action: 'PRODUCT_UPDATED', entityType: 'product', entityId: catalogRows[2].productId, afterJson: { name: catalogRows[2].productName }, days: 6 },
        { action: 'ORDER_DRIVER_ASSIGNED', entityType: 'order', entityId: orderRefs[3]?.id ?? null, afterJson: { driverName: 'Suresh Kumar' }, days: 5 },
        { action: 'ORDER_STATUS_UPDATED', entityType: 'order', entityId: orderRefs[5]?.id ?? null, beforeJson: { status: 'PACKED' }, afterJson: { status: 'OUT_FOR_DELIVERY' }, days: 4 },
        { action: 'COD_PAYMENT_COLLECTED', entityType: 'order', entityId: orderRefs[6]?.id ?? null, afterJson: { paymentStatus: 'COD_COLLECTED' }, days: 3 },
        { action: 'REFUND_APPROVED', entityType: 'support_ticket', entityId: 'YM-SUP-2003', afterJson: { ticketNumber: 'YM-SUP-2003', refundAmountPaise: 22000 }, days: 2 },
        { action: 'SUPPORT_TICKET_UPDATED', entityType: 'support_ticket', entityId: 'YM-SUP-2005', afterJson: { status: 'RESOLVED' }, days: 1 },
        { action: 'PRODUCTS_BULK_IMPORTED', entityType: 'product_bulk_import', entityId: null, afterJson: { filename: 'weekly-stock-sheet.xlsx', created: 0, updated: 14, skipped: 0 }, days: 1 },
        { action: 'ADMIN_LOGIN', entityType: 'user', entityId: ownerUserId, afterJson: { email: 'owner@adn.com' }, days: 0 },
      ];

      for (const a of activityEntries) {
        const ts = daysAgo(a.days, 14);
        await db.insert(adminActivityLogs).values({
          actorUserId: ownerUserId,
          action: a.action,
          entityType: a.entityType,
          entityId: a.entityId,
          beforeJson: 'beforeJson' in a ? (a.beforeJson as Record<string, unknown>) : null,
          afterJson: a.afterJson as Record<string, unknown>,
          createdAt: ts,
        });
      }
    }
  }

  // Print final counts
  const counts = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(users),
    db.select({ c: sql<number>`count(*)::int` }).from(orders),
    db.select({ c: sql<number>`count(*)::int` }).from(deliveryDrivers),
    db.select({ c: sql<number>`count(*)::int` }).from(supportTickets),
    db.select({ c: sql<number>`count(*)::int` }).from(notificationEvents),
    db.select({ c: sql<number>`count(*)::int` }).from(adminActivityLogs),
  ]);
  console.log('Demo seed complete:', {
    users: counts[0][0].c,
    orders: counts[1][0].c,
    drivers: counts[2][0].c,
    supportTickets: counts[3][0].c,
    whatsappLogs: counts[4][0].c,
    activityLogs: counts[5][0].c,
  });
}

seedDemo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  });
