import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminActivityLogs,
  cartItems,
  carts,
  categories,
  productBatches,
  products,
  productVariants,
  promoBanners,
  purchaseOrders,
  suppliers,
  users,
} from './schema.ts';

function daysFromNow(days: number, hours = 12): Date {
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

async function seedOps() {
  console.log('Seeding dark-store ops, batches, suppliers, POs, banners & GST slabs...');

  // 1. Assign realistic bin locations, GST slabs, and cost prices to product variants
  const variantRows = await db
    .select({
      id: productVariants.id,
      sku: productVariants.sku,
      productName: products.name,
      variantLabel: productVariants.label,
      sellingPricePaise: productVariants.sellingPricePaise,
      stockQty: productVariants.stockQty,
      categoryName: categories.name,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id));

  for (let i = 0; i < variantRows.length; i++) {
    const v = variantRows[i];
    const aisle = AISLE_BY_CATEGORY[v.categoryName] ?? 'Z1';
    const rack = String(1 + (i % 6)).padStart(2, '0');
    const shelf = String(1 + (i % 4));
    const binLocation = `${aisle}-${rack}-S${shelf}`;
    const gstRatePercent = GST_BY_CATEGORY[v.categoryName] ?? 5;
    const costPricePaise = Math.round(v.sellingPricePaise * 0.72);
    await db
      .update(productVariants)
      .set({ binLocation, gstRatePercent, costPricePaise })
      .where(eq(productVariants.id, v.id));
  }

  // 2. Seed 5 Suppliers
  const supplierSpecs = [
    { name: 'Kaveri Fresh Farms LLP', contactName: 'Ramesh Natarajan', phone: '+91 98400 71001', email: 'orders@kaverifarms.example', gstin: '33AABCK4412M1Z5', categoriesSupplied: 'Vegetables, Fruits', leadTimeDays: 1, ratingTenths: 49 },
    { name: 'Deccan Dairy Cooperative', contactName: 'Lakshmi Devi', phone: '+91 98400 71002', email: 'dispatch@deccandairy.example', gstin: '29AABCD2288P1Z2', categoriesSupplied: 'Dairy', leadTimeDays: 1, ratingTenths: 48 },
    { name: 'Malabar Spice Traders', contactName: 'Joseph Matthew', phone: '+91 98400 71003', email: 'b2b@malabarspices.example', gstin: '32AABCM9901K1Z8', categoriesSupplied: 'Masala & Spices, Rice & Grains', leadTimeDays: 3, ratingTenths: 47 },
    { name: 'Metro FMCG Distributors', contactName: 'Sandeep Gupta', phone: '+91 98400 71004', email: 'accounts@metrofmcg.example', gstin: '33AABCM5510R1Z1', categoriesSupplied: 'Snacks & Beverages, Personal Care', leadTimeDays: 2, ratingTenths: 45 },
    { name: 'CleanHome Essentials Pvt Ltd', contactName: 'Neha Kulkarni', phone: '+91 98400 71005', email: 'supply@cleanhome.example', gstin: '29AABCC1120E1Z9', categoriesSupplied: 'Home Essentials, Cleaning Products', leadTimeDays: 4, ratingTenths: 46 },
  ];

  const supplierIds: string[] = [];
  for (const s of supplierSpecs) {
    const [existing] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.name, s.name)).limit(1);
    if (existing) {
      supplierIds.push(existing.id);
    } else {
      const [inserted] = await db.insert(suppliers).values(s).returning({ id: suppliers.id });
      supplierIds.push(inserted.id);
    }
  }

  // 3. Seed 12 Product Batches (FEFO expiry tracking)
  const [{ batchCount }] = await db.select({ batchCount: sql<number>`count(*)::int` }).from(productBatches);
  if (batchCount === 0 && variantRows.length >= 12) {
    const expiryOffsets = [-1, 1, 2, 4, 6, 9, 14, 21, 30, 45, 75, 120];
    for (let i = 0; i < expiryOffsets.length; i++) {
      const v = variantRows[(i * 5) % variantRows.length];
      const offset = expiryOffsets[i];
      const status = offset < 0 ? 'EXPIRED' : offset <= 3 ? 'NEAR_EXPIRY' : 'ACTIVE';
      const clearanceDiscountPercent = offset > 0 && offset <= 2 ? 25 : offset > 2 && offset <= 5 ? 10 : 0;
      await db.insert(productBatches).values({
        variantId: v.id,
        supplierId: supplierIds[i % supplierIds.length],
        batchCode: `YM-B26-${String(101 + i)}`,
        qtyReceived: 40 + (i % 4) * 10,
        qtyRemaining: Math.max(4, Math.min(36, v.stockQty || 12)),
        costPerUnitPaise: Math.round(v.sellingPricePaise * 0.7),
        manufacturedAt: daysFromNow(offset - 30),
        expiryDate: daysFromNow(offset),
        clearanceDiscountPercent,
        status,
      });
    }
  }

  // 4. Seed 4 Purchase Orders
  const ownerRow = await db.execute(sql`
    SELECT u.id FROM users u
    INNER JOIN user_roles ur ON ur.user_id = u.id
    INNER JOIN roles r ON r.id = ur.role_id
    WHERE r.code = 'OWNER_ADMIN'
    LIMIT 1
  `);
  const ownerId = (ownerRow.rows[0] as { id?: string } | undefined)?.id ?? null;

  const poSpecs = [
    { poNumber: 'PO-2026-041', supplierIdx: 0, status: 'ORDERED', expectedDays: 1, notes: 'Morning farm produce replenishment' },
    { poNumber: 'PO-2026-042', supplierIdx: 1, status: 'ORDERED', expectedDays: 1, notes: 'Chilled van delivery before 6 AM' },
    { poNumber: 'PO-2026-043', supplierIdx: 2, status: 'RECEIVED', expectedDays: -3, notes: 'Whole spice bags verified on arrival' },
    { poNumber: 'PO-2026-044', supplierIdx: 3, status: 'DRAFT', expectedDays: 3, notes: 'Weekend snacks & beverages restock draft' },
  ];

  for (let i = 0; i < poSpecs.length; i++) {
    const spec = poSpecs[i];
    const [existing] = await db.select({ id: purchaseOrders.id }).from(purchaseOrders).where(eq(purchaseOrders.poNumber, spec.poNumber)).limit(1);
    if (existing) continue;

    const picked = [variantRows[(i * 4 + 1) % variantRows.length], variantRows[(i * 4 + 3) % variantRows.length]];
    const itemsJson = picked.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      productName: v.productName,
      variantLabel: v.variantLabel,
      qtyOrdered: 25,
      qtyReceived: spec.status === 'RECEIVED' ? 25 : 0,
      unitCostPaise: Math.round(v.sellingPricePaise * 0.72),
    }));
    const totalPaise = itemsJson.reduce((acc, it) => acc + it.qtyOrdered * it.unitCostPaise, 0);

    await db.insert(purchaseOrders).values({
      poNumber: spec.poNumber,
      supplierId: supplierIds[spec.supplierIdx],
      status: spec.status,
      expectedDate: daysFromNow(spec.expectedDays),
      receivedAt: spec.status === 'RECEIVED' ? daysFromNow(-2) : null,
      totalPaise,
      notes: spec.notes,
      itemsJson,
      createdByUserId: ownerId,
    });
  }

  // 5. Seed 4 Homepage Promo Banners
  const [{ bannerCount }] = await db.select({ bannerCount: sql<number>`count(*)::int` }).from(promoBanners);
  if (bannerCount === 0) {
    await db.insert(promoBanners).values([
      {
        badge: 'Deal of the Day',
        title: 'Farm-Fresh Harvest Sale — Up to 35% Off',
        subtitle: 'Hand-picked vegetables, seasonal fruits, and chilled dairy delivered in your chosen slot.',
        ctaLabel: 'Shop Fresh Deals',
        ctaHref: '/catalog?category=vegetables',
        couponCode: 'FRESH100',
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
        couponCode: 'SAVE10',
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

  // 6. Seed 3 realistic abandoned carts (older than 3 hours)
  const demoCustomers = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(sql`${users.email} LIKE '%@demo.yellomart.local'`)
    .limit(3);

  for (let i = 0; i < demoCustomers.length; i++) {
    const cust = demoCustomers[i];
    const [existingCart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, cust.id)).limit(1);
    let cartId = existingCart?.id;
    const staleDate = new Date(Date.now() - (4 + i * 5) * 60 * 60 * 1000);
    if (!cartId) {
      const [inserted] = await db
        .insert(carts)
        .values({ userId: cust.id, couponCode: i === 0 ? 'WELCOME50' : null, updatedAt: staleDate })
        .returning({ id: carts.id });
      cartId = inserted.id;
    } else {
      await db.update(carts).set({ updatedAt: staleDate }).where(eq(carts.id, cartId));
    }

    const [{ ic }] = await db.select({ ic: sql<number>`count(*)::int` }).from(cartItems).where(eq(cartItems.cartId, cartId));
    if (ic === 0) {
      const chosen = [variantRows[(i * 3 + 2) % variantRows.length], variantRows[(i * 3 + 4) % variantRows.length]];
      for (const v of chosen) {
        await db.insert(cartItems).values({ cartId, variantId: v.id, quantity: 1 + (i % 2) }).onConflictDoNothing();
      }
    }
  }

  if (ownerId) {
    await db.insert(adminActivityLogs).values({
      actorUserId: ownerId,
      action: 'OPS_MODULES_INITIALIZED',
      entityType: 'system',
      afterJson: { suppliers: 5, batches: 12, purchaseOrders: 4, banners: 4 },
    });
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
