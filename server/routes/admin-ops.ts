import { Router } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  cartItems,
  carts,
  categories,
  deliveryDrivers,
  inventoryMovements,
  orderItems,
  orders,
  productBatches,
  products,
  productVariants,
  promoBanners,
  purchaseOrders,
  roles,
  suppliers,
  supportTickets,
  userRoles,
  users,
} from '../../src/db/schema.ts';
import { MOVEMENT_TYPES } from '../../shared/constants.ts';
import { paiseToRupees, rupeesToPaise } from '../../shared/pricing.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { safeCellForSpreadsheet } from '../utils/crypto.ts';
import { recordAdminActivity } from '../services/audit.service.ts';
import { logger } from '../utils/logger.ts';

export const adminOpsRouter = Router();

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().email().optional().or(z.literal('')),
  gstin: z.string().trim().max(20).optional().or(z.literal('')),
  categoriesSupplied: z.string().trim().min(2).max(200).default('Groceries'),
  leadTimeDays: z.number().int().min(0).max(60).default(2),
  ratingTenths: z.number().int().min(10).max(50).optional(),
  isActive: z.boolean().optional(),
});

const batchSchema = z.object({
  variantId: z.string().uuid(),
  supplierId: z.string().uuid().nullable().optional(),
  batchCode: z.string().trim().min(2).max(40),
  qtyReceived: z.number().int().min(1).max(100000),
  costPerUnitRupees: z.number().min(0).max(100000).optional(),
  expiryDate: z.string().min(8),
  incrementStock: z.boolean().optional(),
});

const batchUpdateSchema = z.object({
  qtyRemaining: z.number().int().min(0).max(100000).optional(),
  clearanceDiscountPercent: z.number().int().min(0).max(80).optional(),
  status: z.enum(['ACTIVE', 'NEAR_EXPIRY', 'EXPIRED', 'CLEARED']).optional(),
});

const poCreateSchema = z.object({
  supplierId: z.string().uuid(),
  expectedDate: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  status: z.enum(['DRAFT', 'ORDERED']).default('ORDERED'),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        qtyOrdered: z.number().int().min(1).max(10000),
        unitCostRupees: z.number().min(0).max(100000),
      }),
    )
    .min(1),
});

const bannerSchema = z.object({
  badge: z.string().trim().min(2).max(40),
  title: z.string().trim().min(4).max(120),
  subtitle: z.string().trim().min(4).max(240),
  ctaLabel: z.string().trim().min(2).max(40).default('Shop Now'),
  ctaHref: z.string().trim().min(1).max(200).default('/catalog'),
  couponCode: z.string().trim().max(30).optional().nullable(),
  theme: z.enum(['amber', 'ink', 'emerald', 'crimson']).default('amber'),
  sortOrder: z.number().int().min(0).max(100).default(10),
  isActive: z.boolean().default(true),
  endsAt: z.string().optional().nullable(),
});

// ============================================================
// 1. PICKER / PACKER QUEUE & LIVE DELIVERY SLA MONITOR
// ============================================================
adminOpsRouter.get('/fulfillment', async (_req, res) => {
  try {
    const activeOrders = await db
      .select()
      .from(orders)
      .where(inArray(orders.orderStatus, ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY']))
      .orderBy(asc(orders.createdAt));

    const orderIds = activeOrders.map((o) => o.id);
    const items = orderIds.length
      ? await db
          .select({
            id: orderItems.id,
            orderId: orderItems.orderId,
            variantId: orderItems.variantId,
            productName: orderItems.productNameSnapshot,
            variantLabel: orderItems.variantLabelSnapshot,
            sku: orderItems.skuSnapshot,
            quantity: orderItems.quantity,
            binLocation: productVariants.binLocation,
            stockQty: productVariants.stockQty,
          })
          .from(orderItems)
          .leftJoin(productVariants, eq(orderItems.variantId, productVariants.id))
          .where(inArray(orderItems.orderId, orderIds))
          .orderBy(asc(productVariants.binLocation))
      : [];

    const drivers = await db.select().from(deliveryDrivers).where(eq(deliveryDrivers.isActive, true));
    const driverMap = new Map(drivers.map((d) => [d.id, d]));

    const nowMs = Date.now();
    // Store-local (IST) calendar date, to tell same-day orders from ones booked for a later day.
    const todayIst = new Date(nowMs + 330 * 60 * 1000).toISOString().slice(0, 10);
    const queue = activeOrders.map((o) => {
      const ageMinutes = Math.max(0, Math.round((nowMs - new Date(o.createdAt).getTime()) / 60000));
      const slaTargetMinutes = o.orderStatus === 'OUT_FOR_DELIVERY' ? 45 : 15;
      const slotDate = o.deliverySlotSnapshot?.date ?? null;
      const scheduledLater = Boolean(slotDate && slotDate > todayIst && o.orderStatus !== 'OUT_FOR_DELIVERY');
      const slaState: 'ON_TIME' | 'AT_RISK' | 'BREACHED' | 'SCHEDULED' = scheduledLater
        ? 'SCHEDULED'
        : ageMinutes > slaTargetMinutes * 2
          ? 'BREACHED'
          : ageMinutes > slaTargetMinutes
            ? 'AT_RISK'
            : 'ON_TIME';
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        orderStatus: o.orderStatus,
        paymentMethod: o.paymentMethod,
        grandTotalPaise: o.grandTotalPaise,
        customerName: o.customerSnapshot.name,
        customerPhone: o.shippingAddressSnapshot.phone,
        city: o.shippingAddressSnapshot.city,
        deliverySlot: o.deliverySlotSnapshot?.label ?? 'Express Slot',
        customerNote: o.customerNote,
        createdAt: o.createdAt,
        ageMinutes,
        slaState,
        slotDate,
        assignedDriverId: o.assignedDriverId,
        assignedDriver: o.assignedDriverId ? driverMap.get(o.assignedDriverId) ?? null : null,
        items: items.filter((it) => it.orderId === o.id),
      };
    });

    res.json({
      data: {
        queue,
        drivers,
        counts: {
          placed: queue.filter((q) => q.orderStatus === 'PLACED').length,
          confirmed: queue.filter((q) => q.orderStatus === 'CONFIRMED').length,
          packed: queue.filter((q) => q.orderStatus === 'PACKED').length,
          outForDelivery: queue.filter((q) => q.orderStatus === 'OUT_FOR_DELIVERY').length,
          atRiskOrBreached: queue.filter((q) => q.slaState === 'AT_RISK' || q.slaState === 'BREACHED').length,
        },
      },
    });
  } catch (err) {
    logger.error('Fulfillment queue load failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load fulfillment queue.' } });
  }
});

adminOpsRouter.patch('/variants/:variantId/ops', async (req: AuthRequest, res) => {
  const schema = z.object({
    binLocation: z.string().trim().min(1).max(30).optional(),
    gstRatePercent: z.number().int().refine((n) => [0, 5, 12, 18, 28].includes(n)).optional(),
    costPriceRupees: z.number().min(0).max(100000).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bin location or GST rate.' } });
    return;
  }
  try {
    const variantId = String(req.params['variantId']);
    const [updated] = await db
      .update(productVariants)
      .set({
        ...(parsed.data.binLocation !== undefined ? { binLocation: parsed.data.binLocation.toUpperCase() } : {}),
        ...(parsed.data.gstRatePercent !== undefined ? { gstRatePercent: parsed.data.gstRatePercent } : {}),
        ...(parsed.data.costPriceRupees !== undefined
          ? { costPricePaise: parsed.data.costPriceRupees === null ? null : rupeesToPaise(parsed.data.costPriceRupees) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(productVariants.id, variantId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Variant not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'VARIANT_OPS_UPDATED',
      entityType: 'variant',
      entityId: variantId,
      afterJson: { binLocation: updated.binLocation, gstRatePercent: updated.gstRatePercent },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Variant ops update failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update variant metadata.' } });
  }
});

// ============================================================
// 2. BATCH & EXPIRY TRACKING (FEFO) + DEMAND / REORDER FORECAST
// ============================================================
adminOpsRouter.get('/batches', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: productBatches.id,
        batchCode: productBatches.batchCode,
        variantId: productBatches.variantId,
        sku: productVariants.sku,
        productName: products.name,
        variantLabel: productVariants.label,
        categoryName: categories.name,
        sellingPricePaise: productVariants.sellingPricePaise,
        binLocation: productVariants.binLocation,
        supplierId: productBatches.supplierId,
        supplierName: suppliers.name,
        qtyReceived: productBatches.qtyReceived,
        qtyRemaining: productBatches.qtyRemaining,
        costPerUnitPaise: productBatches.costPerUnitPaise,
        expiryDate: productBatches.expiryDate,
        clearanceDiscountPercent: productBatches.clearanceDiscountPercent,
        status: productBatches.status,
      })
      .from(productBatches)
      .innerJoin(productVariants, eq(productBatches.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(suppliers, eq(productBatches.supplierId, suppliers.id))
      .orderBy(asc(productBatches.expiryDate));

    const nowMs = Date.now();
    const enriched = rows.map((b) => {
      const daysLeft = Math.ceil((new Date(b.expiryDate).getTime() - nowMs) / (24 * 60 * 60 * 1000));
      return { ...b, daysLeft };
    });

    res.json({
      data: {
        batches: enriched,
        counts: {
          total: enriched.length,
          expired: enriched.filter((b) => b.daysLeft < 0 || b.status === 'EXPIRED').length,
          expiringSoon48h: enriched.filter((b) => b.daysLeft >= 0 && b.daysLeft <= 2 && b.status !== 'CLEARED').length,
          expiring7d: enriched.filter((b) => b.daysLeft > 2 && b.daysLeft <= 7 && b.status !== 'CLEARED').length,
          cleared: enriched.filter((b) => b.status === 'CLEARED').length,
        },
      },
    });
  } catch (err) {
    logger.error('Batches list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load batches.' } });
  }
});

adminOpsRouter.post('/batches', async (req: AuthRequest, res) => {
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid batch data.' } });
    return;
  }
  try {
    const expiryDate = new Date(parsed.data.expiryDate);
    if (isNaN(expiryDate.getTime())) {
      res.status(400).json({ error: { code: 'INVALID_DATE', message: 'Invalid expiry date.' } });
      return;
    }
    const daysLeft = Math.ceil((expiryDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
    const status = daysLeft < 0 ? 'EXPIRED' : daysLeft <= 3 ? 'NEAR_EXPIRY' : 'ACTIVE';

    const created = await db.transaction(async (tx) => {
      const [batch] = await tx
        .insert(productBatches)
        .values({
          variantId: parsed.data.variantId,
          supplierId: parsed.data.supplierId || null,
          batchCode: parsed.data.batchCode.toUpperCase(),
          qtyReceived: parsed.data.qtyReceived,
          qtyRemaining: parsed.data.qtyReceived,
          costPerUnitPaise: parsed.data.costPerUnitRupees !== undefined ? rupeesToPaise(parsed.data.costPerUnitRupees) : null,
          expiryDate,
          status,
        })
        .returning();

      if (parsed.data.incrementStock) {
        const [v] = await tx.select().from(productVariants).where(eq(productVariants.id, parsed.data.variantId)).for('update');
        if (v) {
          const nextQty = v.stockQty + parsed.data.qtyReceived;
          await tx.update(productVariants).set({ stockQty: nextQty, updatedAt: new Date() }).where(eq(productVariants.id, v.id));
          await tx.insert(inventoryMovements).values({
            variantId: v.id,
            actorUserId: req.user!.id,
            movementType: MOVEMENT_TYPES.RESTOCK,
            qtyDelta: parsed.data.qtyReceived,
            qtyAfter: nextQty,
            reason: `Batch ${batch.batchCode} received`,
          });
        }
      }
      return batch;
    });

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'BATCH_ADDED',
      entityType: 'product_batch',
      entityId: created.id,
      afterJson: { batchCode: created.batchCode, qtyReceived: created.qtyReceived },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Create batch failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to create batch.' } });
  }
});

adminOpsRouter.patch('/batches/:id', async (req: AuthRequest, res) => {
  const parsed = batchUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid batch update.' } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [updated] = await db
      .update(productBatches)
      .set({
        ...(parsed.data.qtyRemaining !== undefined ? { qtyRemaining: parsed.data.qtyRemaining } : {}),
        ...(parsed.data.clearanceDiscountPercent !== undefined
          ? { clearanceDiscountPercent: parsed.data.clearanceDiscountPercent }
          : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(productBatches.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Batch not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: parsed.data.clearanceDiscountPercent ? 'BATCH_CLEARANCE_APPLIED' : 'BATCH_UPDATED',
      entityType: 'product_batch',
      entityId: id,
      afterJson: {
        batchCode: updated.batchCode,
        status: updated.status,
        clearanceDiscountPercent: updated.clearanceDiscountPercent,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Update batch failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update batch.' } });
  }
});

adminOpsRouter.get('/inventory/demand', async (_req, res) => {
  try {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const sales14d = await db
      .select({
        variantId: orderItems.variantId,
        unitsSold14d: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
        revenue14dPaise: sql<number>`coalesce(sum(${orderItems.lineTotalPaise}), 0)::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(and(sql`${orders.createdAt} >= ${since}`, ne(orders.orderStatus, 'CANCELLED')))
      .groupBy(orderItems.variantId);

    const salesMap = new Map(sales14d.map((s) => [s.variantId, s]));

    const allVars = await db
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        productName: products.name,
        variantLabel: productVariants.label,
        categoryName: categories.name,
        stockQty: productVariants.stockQty,
        lowStockThreshold: productVariants.lowStockThreshold,
        binLocation: productVariants.binLocation,
        gstRatePercent: productVariants.gstRatePercent,
        sellingPricePaise: productVariants.sellingPricePaise,
        costPricePaise: productVariants.costPricePaise,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(productVariants.isActive, true));

    const items = allVars
      .map((v) => {
        const s = salesMap.get(v.variantId);
        const unitsSold14d = s?.unitsSold14d ?? 0;
        const dailyVelocity = Number((unitsSold14d / 14).toFixed(2));
        const daysOfCover =
          dailyVelocity > 0 ? Math.round(v.stockQty / dailyVelocity) : v.stockQty > 0 ? 999 : 0;
        const suggestedReorderQty =
          v.stockQty <= v.lowStockThreshold || daysOfCover <= 7
            ? Math.max(20, Math.ceil(dailyVelocity * 14) - v.stockQty)
            : 0;
        return {
          ...v,
          unitsSold14d,
          revenue14dPaise: s?.revenue14dPaise ?? 0,
          dailyVelocity,
          daysOfCover,
          suggestedReorderQty,
          riskLevel:
            v.stockQty === 0
              ? 'STOCKOUT'
              : daysOfCover <= 5 || v.stockQty <= v.lowStockThreshold
                ? 'REORDER_NOW'
                : daysOfCover <= 12
                  ? 'WATCH'
                  : 'HEALTHY',
        };
      })
      .sort((a, b) => a.daysOfCover - b.daysOfCover || b.unitsSold14d - a.unitsSold14d);

    res.json({
      data: {
        items,
        summary: {
          stockouts: items.filter((i) => i.riskLevel === 'STOCKOUT').length,
          reorderNow: items.filter((i) => i.riskLevel === 'REORDER_NOW').length,
          watch: items.filter((i) => i.riskLevel === 'WATCH').length,
          healthy: items.filter((i) => i.riskLevel === 'HEALTHY').length,
        },
      },
    });
  } catch (err) {
    logger.error('Demand forecast failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to compute demand forecast.' } });
  }
});

// ============================================================
// 3. SUPPLIERS & PURCHASE ORDERS (PO + GRN AUTO-STOCK-IN)
// ============================================================
adminOpsRouter.get('/suppliers', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        contactName: suppliers.contactName,
        phone: suppliers.phone,
        email: suppliers.email,
        gstin: suppliers.gstin,
        categoriesSupplied: suppliers.categoriesSupplied,
        leadTimeDays: suppliers.leadTimeDays,
        ratingTenths: suppliers.ratingTenths,
        isActive: suppliers.isActive,
        poCount: sql<number>`(SELECT count(*)::int FROM purchase_orders po WHERE po.supplier_id = "suppliers"."id")`,
      })
      .from(suppliers)
      .orderBy(desc(suppliers.isActive), asc(suppliers.name));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Suppliers list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load suppliers.' } });
  }
});

adminOpsRouter.post('/suppliers', async (req: AuthRequest, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid supplier.' } });
    return;
  }
  try {
    const [created] = await db
      .insert(suppliers)
      .values({
        name: parsed.data.name,
        contactName: parsed.data.contactName,
        phone: parsed.data.phone,
        email: parsed.data.email || null,
        gstin: parsed.data.gstin ? parsed.data.gstin.toUpperCase() : null,
        categoriesSupplied: parsed.data.categoriesSupplied,
        leadTimeDays: parsed.data.leadTimeDays,
        ratingTenths: parsed.data.ratingTenths ?? 46,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'SUPPLIER_ADDED',
      entityType: 'supplier',
      entityId: created.id,
      afterJson: { name: created.name },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Create supplier failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to add supplier.' } });
  }
});

adminOpsRouter.patch('/suppliers/:id', async (req: AuthRequest, res) => {
  const parsed = supplierSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid supplier fields.' } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [updated] = await db
      .update(suppliers)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.contactName !== undefined ? { contactName: parsed.data.contactName } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email || null } : {}),
        ...(parsed.data.gstin !== undefined ? { gstin: parsed.data.gstin ? parsed.data.gstin.toUpperCase() : null } : {}),
        ...(parsed.data.categoriesSupplied !== undefined ? { categoriesSupplied: parsed.data.categoriesSupplied } : {}),
        ...(parsed.data.leadTimeDays !== undefined ? { leadTimeDays: parsed.data.leadTimeDays } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Supplier not found.' } });
      return;
    }
    res.json({ data: updated });
  } catch (err) {
    logger.error('Update supplier failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update supplier.' } });
  }
});

adminOpsRouter.get('/purchase-orders', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        status: purchaseOrders.status,
        expectedDate: purchaseOrders.expectedDate,
        receivedAt: purchaseOrders.receivedAt,
        totalPaise: purchaseOrders.totalPaise,
        notes: purchaseOrders.notes,
        itemsJson: purchaseOrders.itemsJson,
        createdAt: purchaseOrders.createdAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .orderBy(desc(purchaseOrders.createdAt));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Purchase orders list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load purchase orders.' } });
  }
});

adminOpsRouter.post('/purchase-orders', async (req: AuthRequest, res) => {
  const parsed = poCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid PO data.' } });
    return;
  }
  try {
    const variantIds = parsed.data.items.map((it) => it.variantId);
    const vars = await db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        label: productVariants.label,
        productName: products.name,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(inArray(productVariants.id, variantIds));
    const vMap = new Map(vars.map((v) => [v.id, v]));

    const itemsJson = parsed.data.items.map((it) => {
      const meta = vMap.get(it.variantId);
      if (!meta) throw new Error('One or more selected SKUs no longer exist.');
      return {
        variantId: it.variantId,
        sku: meta.sku,
        productName: meta.productName,
        variantLabel: meta.label,
        qtyOrdered: it.qtyOrdered,
        qtyReceived: 0,
        unitCostPaise: rupeesToPaise(it.unitCostRupees),
      };
    });
    const totalPaise = itemsJson.reduce((acc, it) => acc + it.qtyOrdered * it.unitCostPaise, 0);
    const poNumber = `PO-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;

    const [created] = await db
      .insert(purchaseOrders)
      .values({
        poNumber,
        supplierId: parsed.data.supplierId,
        status: parsed.data.status,
        expectedDate: parsed.data.expectedDate ? new Date(parsed.data.expectedDate) : null,
        totalPaise,
        notes: parsed.data.notes || null,
        itemsJson,
        createdByUserId: req.user!.id,
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PO_CREATED',
      entityType: 'purchase_order',
      entityId: created.id,
      afterJson: { poNumber: created.poNumber, totalPaise },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Create PO failed', err);
    res.status(400).json({ error: { code: 'CREATE_FAILED', message: err instanceof Error ? err.message : 'Unable to create purchase order.' } });
  }
});

adminOpsRouter.post('/purchase-orders/:id/receive', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const result = await db.transaction(async (tx) => {
      const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
      if (!po) return null;
      if (po.status === 'RECEIVED') {
        throw new Error('This purchase order has already been received.');
      }

      const receivedItems = [];
      for (const it of po.itemsJson) {
        const [v] = await tx
          .select()
          .from(productVariants)
          .where(eq(productVariants.id, it.variantId))
          .for('update');
        if (v) {
          const nextQty = v.stockQty + it.qtyOrdered;
          await tx
            .update(productVariants)
            .set({ stockQty: nextQty, costPricePaise: it.unitCostPaise, updatedAt: new Date() })
            .where(eq(productVariants.id, v.id));
          await tx.insert(inventoryMovements).values({
            variantId: v.id,
            actorUserId: req.user!.id,
            movementType: MOVEMENT_TYPES.RESTOCK,
            qtyDelta: it.qtyOrdered,
            qtyAfter: nextQty,
            reason: `GRN received for ${po.poNumber}`,
          });
        }
        receivedItems.push({ ...it, qtyReceived: it.qtyOrdered });
      }

      const [updated] = await tx
        .update(purchaseOrders)
        .set({
          status: 'RECEIVED',
          receivedAt: new Date(),
          itemsJson: receivedItems,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id))
        .returning();
      return updated;
    });

    if (!result) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Purchase order not found.' } });
      return;
    }

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PO_GRN_RECEIVED',
      entityType: 'purchase_order',
      entityId: id,
      afterJson: { poNumber: result.poNumber, itemsCount: result.itemsJson.length },
    });
    res.json({ data: result });
  } catch (err) {
    logger.error('Receive PO failed', err);
    res.status(400).json({ error: { code: 'GRN_FAILED', message: err instanceof Error ? err.message : 'Unable to receive PO.' } });
  }
});

// ============================================================
// 4. FINANCE: GST TAX LEDGER & DRIVER COD RECONCILIATION
// ============================================================
adminOpsRouter.get('/finance', async (_req, res) => {
  try {
    const gstRows = await db
      .select({
        gstRatePercent: sql<number>`coalesce(${productVariants.gstRatePercent}, 5)::int`,
        unitsSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
        grossPaise: sql<number>`coalesce(sum(${orderItems.lineTotalPaise}), 0)::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .leftJoin(productVariants, eq(orderItems.variantId, productVariants.id))
      .where(and(ne(orders.orderStatus, 'CANCELLED'), ne(orders.orderStatus, 'PENDING_PAYMENT')))
      .groupBy(sql`coalesce(${productVariants.gstRatePercent}, 5)`)
      .orderBy(sql`coalesce(${productVariants.gstRatePercent}, 5)`);

    const gstSlabs = gstRows.map((g) => {
      const rate = g.gstRatePercent;
      const taxablePaise = rate > 0 ? Math.round((g.grossPaise * 100) / (100 + rate)) : g.grossPaise;
      const totalGstPaise = g.grossPaise - taxablePaise;
      const cgstPaise = Math.round(totalGstPaise / 2);
      const sgstPaise = totalGstPaise - cgstPaise;
      return {
        gstRatePercent: rate,
        unitsSold: g.unitsSold,
        grossPaise: g.grossPaise,
        taxablePaise,
        cgstPaise,
        sgstPaise,
        totalGstPaise,
      };
    });

    const codByDriver = await db
      .select({
        driverId: deliveryDrivers.id,
        driverName: deliveryDrivers.fullName,
        vehicleNumber: deliveryDrivers.vehicleNumber,
        zone: deliveryDrivers.zone,
        codPendingPaise: sql<number>`coalesce(sum(CASE WHEN ${orders.paymentStatus} = 'COD_PENDING' AND ${orders.orderStatus} <> 'CANCELLED' THEN ${orders.grandTotalPaise} ELSE 0 END), 0)::int`,
        codCollectedPaise: sql<number>`coalesce(sum(CASE WHEN ${orders.paymentStatus} = 'COD_COLLECTED' THEN ${orders.grandTotalPaise} ELSE 0 END), 0)::int`,
        codOrderCount: sql<number>`count(CASE WHEN ${orders.paymentMethod} = 'COD' AND ${orders.orderStatus} <> 'CANCELLED' THEN 1 END)::int`,
      })
      .from(deliveryDrivers)
      .leftJoin(orders, eq(orders.assignedDriverId, deliveryDrivers.id))
      .groupBy(deliveryDrivers.id, deliveryDrivers.fullName, deliveryDrivers.vehicleNumber, deliveryDrivers.zone);

    const [rzpSummary] = await db
      .select({
        orderCount: sql<number>`count(*)::int`,
        grossPaise: sql<number>`coalesce(sum(${orders.grandTotalPaise}), 0)::int`,
      })
      .from(orders)
      .where(and(eq(orders.paymentMethod, 'RAZORPAY'), ne(orders.orderStatus, 'CANCELLED')));

    const [refundSummary] = await db
      .select({
        count: sql<number>`count(*)::int`,
        totalPaise: sql<number>`coalesce(sum(${supportTickets.refundAmountPaise}), 0)::int`,
      })
      .from(supportTickets)
      .where(eq(supportTickets.status, 'REFUNDED'));

    res.json({
      data: {
        gstSlabs,
        totals: {
          grossPaise: gstSlabs.reduce((a, b) => a + b.grossPaise, 0),
          taxablePaise: gstSlabs.reduce((a, b) => a + b.taxablePaise, 0),
          totalGstPaise: gstSlabs.reduce((a, b) => a + b.totalGstPaise, 0),
          razorpayGrossPaise: rzpSummary?.grossPaise ?? 0,
          razorpayOrderCount: rzpSummary?.orderCount ?? 0,
          estGatewayFeePaise: Math.round((rzpSummary?.grossPaise ?? 0) * 0.02),
          refundsCount: refundSummary?.count ?? 0,
          refundsPaise: refundSummary?.totalPaise ?? 0,
          codPendingPaise: codByDriver.reduce((a, d) => a + d.codPendingPaise, 0),
          codCollectedPaise: codByDriver.reduce((a, d) => a + d.codCollectedPaise, 0),
        },
        codByDriver,
      },
    });
  } catch (err) {
    logger.error('Finance overview failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load finance ledger.' } });
  }
});

adminOpsRouter.get('/finance/export-gst', async (_req, res) => {
  try {
    const rows = await db
      .select({
        orderNumber: orders.orderNumber,
        orderDate: orders.createdAt,
        sku: orderItems.skuSnapshot,
        product: orderItems.productNameSnapshot,
        qty: orderItems.quantity,
        grossPaise: orderItems.lineTotalPaise,
        gstRatePercent: sql<number>`coalesce(${productVariants.gstRatePercent}, 5)::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .leftJoin(productVariants, eq(orderItems.variantId, productVariants.id))
      .where(and(ne(orders.orderStatus, 'CANCELLED'), ne(orders.orderStatus, 'PENDING_PAYMENT')))
      .orderBy(desc(orders.createdAt));

    const wb = new ExcelJS.Workbook();
    wb.creator = 'YelloMart Finance';
    const ws = wb.addWorksheet('GST Sales Ledger');
    ws.columns = [
      { header: 'Order Number', key: 'orderNumber', width: 20 },
      { header: 'Date', key: 'date', width: 14 },
      { header: 'SKU', key: 'sku', width: 16 },
      { header: 'Product', key: 'product', width: 30 },
      { header: 'Qty', key: 'qty', width: 8 },
      { header: 'GST %', key: 'gstRate', width: 8 },
      { header: 'Taxable Value (INR)', key: 'taxable', width: 18 },
      { header: 'CGST (INR)', key: 'cgst', width: 14 },
      { header: 'SGST (INR)', key: 'sgst', width: 14 },
      { header: 'Gross Total (INR)', key: 'gross', width: 18 },
    ];
    for (const r of rows) {
      const taxable = r.gstRatePercent > 0 ? Math.round((r.grossPaise * 100) / (100 + r.gstRatePercent)) : r.grossPaise;
      const gst = r.grossPaise - taxable;
      const cgst = Math.round(gst / 2);
      const sgst = gst - cgst;
      ws.addRow({
        orderNumber: safeCellForSpreadsheet(r.orderNumber),
        date: new Date(r.orderDate).toISOString().slice(0, 10),
        sku: safeCellForSpreadsheet(r.sku),
        product: safeCellForSpreadsheet(r.product),
        qty: r.qty,
        gstRate: r.gstRatePercent,
        taxable: paiseToRupees(taxable),
        cgst: paiseToRupees(cgst),
        sgst: paiseToRupees(sgst),
        gross: paiseToRupees(r.grossPaise),
      });
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="yellomart-gst-ledger-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    res.send(buf);
  } catch (err) {
    logger.error('GST export failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to export GST ledger.' } });
  }
});

// Partial / item-level refund helper from Order Detail
adminOpsRouter.post('/orders/:id/partial-refund', async (req: AuthRequest, res) => {
  const schema = z.object({
    amountRupees: z.number().positive().max(1000000),
    reason: z.string().trim().min(4).max(300),
    itemLabel: z.string().trim().max(180).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter valid refund amount and reason.' } });
    return;
  }
  try {
    const orderId = String(req.params['id']);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }
    const amountPaise = rupeesToPaise(parsed.data.amountRupees);
    if (amountPaise > order.grandTotalPaise) {
      res.status(400).json({ error: { code: 'INVALID_AMOUNT', message: 'Refund cannot exceed order total.' } });
      return;
    }
    const ticketNumber = `YM-REF-${Math.floor(1000 + Math.random() * 9000)}`;
    const topicLabel = parsed.data.itemLabel
      ? `Item Refund: ${parsed.data.itemLabel}`
      : 'Partial / Item-Level Refund';
    const [ticket] = await db
      .insert(supportTickets)
      .values({
        ticketNumber,
        userId: order.userId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerSnapshot.name,
        customerEmail: order.customerSnapshot.email,
        customerPhone: order.customerSnapshot.phone ?? order.shippingAddressSnapshot.phone,
        type: 'REFUND',
        topic: topicLabel,
        resolution: order.paymentMethod === 'COD' ? 'Store Credit / Cash' : 'Original Payment Method',
        refundAmountPaise: amountPaise,
        description: parsed.data.reason,
        priority: 'HIGH',
        status: 'REFUNDED',
        adminNote: `Issued directly from Order ${order.orderNumber}`,
        resolvedAt: new Date(),
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PARTIAL_REFUND_ISSUED',
      entityType: 'order',
      entityId: orderId,
      afterJson: { orderNumber: order.orderNumber, ticketNumber, amountPaise, itemLabel: parsed.data.itemLabel ?? null },
    });
    res.status(201).json({ data: ticket });
  } catch (err) {
    logger.error('Partial refund failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to record partial refund.' } });
  }
});

// ============================================================
// 5. GROWTH: RFM SEGMENTS, ABANDONED CARTS, BANNERS & RBAC
// ============================================================
adminOpsRouter.get('/growth/rfm', async (_req, res) => {
  try {
    const customers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        orderCount: sql<number>`(SELECT count(*)::int FROM orders o WHERE o.user_id = "users"."id" AND o.order_status <> 'CANCELLED')`,
        totalSpentPaise: sql<number>`(SELECT coalesce(sum(o.grand_total_paise), 0)::int FROM orders o WHERE o.user_id = "users"."id" AND o.order_status <> 'CANCELLED')`,
        lastOrderAt: sql<string | null>`(SELECT max(o.created_at) FROM orders o WHERE o.user_id = "users"."id" AND o.order_status <> 'CANCELLED')`,
      })
      .from(users)
      .where(
        sql`NOT EXISTS (
          SELECT 1 FROM user_roles ur
          INNER JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = ${users.id}
            AND r.code IN ('OWNER_ADMIN', 'STAFF_MANAGER')
        )`,
      );

    const nowMs = Date.now();
    const segmented = customers.map((c) => {
      const recencyDays = c.lastOrderAt
        ? Math.max(0, Math.floor((nowMs - new Date(c.lastOrderAt).getTime()) / (24 * 60 * 60 * 1000)))
        : 999;
      let segment: 'VIP' | 'LOYAL' | 'AT_RISK' | 'NEW' = 'NEW';
      if (c.orderCount >= 4 && c.totalSpentPaise >= 250000) segment = 'VIP';
      else if (recencyDays > 14 && c.orderCount > 0) segment = 'AT_RISK';
      else if (c.orderCount >= 2) segment = 'LOYAL';
      return { ...c, recencyDays, segment };
    });

    res.json({
      data: {
        customers: segmented.sort((a, b) => b.totalSpentPaise - a.totalSpentPaise),
        summary: {
          vip: segmented.filter((c) => c.segment === 'VIP').length,
          loyal: segmented.filter((c) => c.segment === 'LOYAL').length,
          atRisk: segmented.filter((c) => c.segment === 'AT_RISK').length,
          new: segmented.filter((c) => c.segment === 'NEW').length,
        },
      },
    });
  } catch (err) {
    logger.error('RFM segmentation failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to compute customer segments.' } });
  }
});

adminOpsRouter.get('/growth/abandoned-carts', async (_req, res) => {
  try {
    const activeCarts = await db
      .select({
        cartId: carts.id,
        userId: carts.userId,
        customerName: users.fullName,
        customerEmail: users.email,
        couponCode: carts.couponCode,
        updatedAt: carts.updatedAt,
      })
      .from(carts)
      .innerJoin(users, eq(carts.userId, users.id))
      .orderBy(desc(carts.updatedAt));

    const cartIds = activeCarts.map((c) => c.cartId);
    const lines = cartIds.length
      ? await db
          .select({
            cartId: cartItems.cartId,
            productName: products.name,
            variantLabel: productVariants.label,
            quantity: cartItems.quantity,
            unitPricePaise: productVariants.sellingPricePaise,
          })
          .from(cartItems)
          .innerJoin(productVariants, eq(cartItems.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(inArray(cartItems.cartId, cartIds))
      : [];

    const nowMs = Date.now();
    const enriched = activeCarts
      .map((c) => {
        const items = lines.filter((l) => l.cartId === c.cartId);
        const valuePaise = items.reduce((acc, it) => acc + it.quantity * it.unitPricePaise, 0);
        const idleHours = Math.max(0, Math.round((nowMs - new Date(c.updatedAt).getTime()) / (60 * 60 * 1000)));
        return { ...c, items, itemCount: items.reduce((a, b) => a + b.quantity, 0), valuePaise, idleHours };
      })
      .filter((c) => c.itemCount > 0);

    res.json({
      data: {
        carts: enriched,
        totalAbandonedValuePaise: enriched.reduce((a, c) => a + c.valuePaise, 0),
      },
    });
  } catch (err) {
    logger.error('Abandoned carts load failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load abandoned carts.' } });
  }
});

// Promo Banners CRUD
adminOpsRouter.get('/banners', async (_req, res) => {
  try {
    const rows = await db.select().from(promoBanners).orderBy(asc(promoBanners.sortOrder), desc(promoBanners.createdAt));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Banners list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load banners.' } });
  }
});

adminOpsRouter.post('/banners', async (req: AuthRequest, res) => {
  const parsed = bannerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid banner.' } });
    return;
  }
  try {
    const [created] = await db
      .insert(promoBanners)
      .values({
        badge: parsed.data.badge,
        title: parsed.data.title,
        subtitle: parsed.data.subtitle,
        ctaLabel: parsed.data.ctaLabel,
        ctaHref: parsed.data.ctaHref.startsWith('/') ? parsed.data.ctaHref : '/catalog',
        couponCode: parsed.data.couponCode ? parsed.data.couponCode.toUpperCase() : null,
        theme: parsed.data.theme,
        sortOrder: parsed.data.sortOrder,
        isActive: parsed.data.isActive,
        endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
      })
      .returning();
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'BANNER_CREATED',
      entityType: 'promo_banner',
      entityId: created.id,
      afterJson: { title: created.title, theme: created.theme },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Create banner failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to create banner.' } });
  }
});

adminOpsRouter.patch('/banners/:id', async (req: AuthRequest, res) => {
  const parsed = bannerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid banner update.' } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [updated] = await db
      .update(promoBanners)
      .set({
        ...(parsed.data.badge !== undefined ? { badge: parsed.data.badge } : {}),
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.subtitle !== undefined ? { subtitle: parsed.data.subtitle } : {}),
        ...(parsed.data.ctaLabel !== undefined ? { ctaLabel: parsed.data.ctaLabel } : {}),
        ...(parsed.data.ctaHref !== undefined
          ? { ctaHref: parsed.data.ctaHref.startsWith('/') ? parsed.data.ctaHref : '/catalog' }
          : {}),
        ...(parsed.data.couponCode !== undefined
          ? { couponCode: parsed.data.couponCode ? parsed.data.couponCode.toUpperCase() : null }
          : {}),
        ...(parsed.data.theme !== undefined ? { theme: parsed.data.theme } : {}),
        ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(promoBanners.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Banner not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'BANNER_UPDATED',
      entityType: 'promo_banner',
      entityId: id,
      afterJson: { title: updated.title, isActive: updated.isActive },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Update banner failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update banner.' } });
  }
});

adminOpsRouter.delete('/banners/:id', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [deleted] = await db.delete(promoBanners).where(eq(promoBanners.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Banner not found.' } });
      return;
    }
    res.json({ data: { id: deleted.id } });
  } catch (err) {
    logger.error('Delete banner failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to delete banner.' } });
  }
});

// Staff & RBAC Permission Matrix
adminOpsRouter.get('/rbac/matrix', async (_req, res) => {
  try {
    const staffUsers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        roleCode: roles.code,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(inArray(roles.code, ['OWNER_ADMIN', 'STAFF_MANAGER']));

    const matrix = [
      { role: 'OWNER_ADMIN', label: 'Owner Admin', catalog: true, orders: true, fulfillment: true, suppliers: true, finance: true, support: true, growth: true, settings: true },
      { role: 'STAFF_MANAGER', label: 'Store Manager', catalog: true, orders: true, fulfillment: true, suppliers: true, finance: false, support: true, growth: true, settings: false },
      { role: 'PICKER_PACKER', label: 'Picker / Packer (Planned)', catalog: false, orders: false, fulfillment: true, suppliers: false, finance: false, support: false, growth: false, settings: false },
      { role: 'SUPPORT_AGENT', label: 'Support Agent (Planned)', catalog: false, orders: true, fulfillment: false, suppliers: false, finance: false, support: true, growth: false, settings: false },
      { role: 'ACCOUNTANT', label: 'Accountant (Planned)', catalog: false, orders: true, fulfillment: false, suppliers: true, finance: true, support: false, growth: false, settings: false },
    ];

    res.json({ data: { staffUsers, matrix } });
  } catch (err) {
    logger.error('RBAC matrix load failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load RBAC matrix.' } });
  }
});
