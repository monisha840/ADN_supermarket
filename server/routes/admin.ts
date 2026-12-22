import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminActivityLogs,
  categories,
  coupons,
  deliverySlots,
  inventoryMovements,
  notificationAttempts,
  notificationEvents,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  productImages,
  products,
  productVariants,
  storeSettings,
  users,
} from '../../src/db/schema.ts';
import {
  categorySchema,
  couponInputSchema,
  deliverySlotSchema,
  orderStatusUpdateSchema,
  productInputSchema,
  stockAdjustmentSchema,
  storeSettingsSchema,
} from '../../shared/schemas.ts';
import { computeDiscountPercent, rupeesToPaise, slugify } from '../../shared/pricing.ts';
import { MOVEMENT_TYPES, PAYMENT_STATUS, ROLE_CODES, type OrderStatus } from '../../shared/constants.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { isSafeImageUrl } from '../utils/crypto.ts';
import { env, isRazorpayConfigured, isWhatsAppLiveConfigured } from '../config/env.ts';
import { getActiveWhatsAppMode } from '../integrations/whatsapp.ts';
import { recordAdminActivity } from '../services/audit.service.ts';
import { dispatchNotificationEvent } from '../services/notification.service.ts';
import { DomainError, transitionOrderStatus } from '../services/order.service.ts';
import {
  generateSalesExcelBuffer,
  generateSalesPdfBuffer,
  getSalesReportData,
} from '../services/report.service.ts';
import { logger } from '../utils/logger.ts';

export const adminRouter = Router();

// Protect every admin route
adminRouter.use(requireAuth, requireRole([ROLE_CODES.OWNER_ADMIN, ROLE_CODES.STAFF_MANAGER]));

const uploadsRoot = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsRoot, { recursive: true });

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsRoot),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIMES[file.mimetype] ?? '.jpg';
      cb(null, `${crypto.randomBytes(12).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES[file.mimetype]) {
      cb(new Error('Only JPG, PNG, and WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function parseBody<T>(
  schema: { safeParse: (data: unknown) => { success: boolean; data?: T; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } } },
  body: unknown,
) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of result.error?.issues ?? []) {
      const key = issue.path.map(String).join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false as const, message: result.error?.issues[0]?.message ?? 'Invalid input', fieldErrors };
  }
  return { ok: true as const, data: result.data as T };
}

// ---------- Image Upload ----------
adminRouter.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: { code: 'NO_FILE', message: 'Please choose an image file (JPG, PNG, WebP, max 5MB).' } });
    return;
  }
  const safeName = path.basename(req.file.filename);
  res.status(201).json({ data: { url: `/uploads/${safeName}` } });
});

// ---------- Overview Dashboard ----------
adminRouter.get('/overview', async (_req, res) => {
  try {
    const report = await getSalesReportData({ range: 'daily' });
    const recentOrders = await db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(8);

    res.json({
      data: {
        totals: report.totals,
        customerCount: report.customerCount,
        lowStockCount: report.lowStock.length,
        timeSeries: report.timeSeries,
        bestSellers: report.bestSellers,
        byCategory: report.byCategory,
        lowStock: report.lowStock,
        recentOrders,
        integrations: {
          razorpayConfigured: isRazorpayConfigured(),
          whatsappMode: getActiveWhatsAppMode(),
          whatsappLiveConfigured: isWhatsAppLiveConfigured(),
        },
      },
    });
  } catch (err) {
    logger.error('Admin overview failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load dashboard overview.' } });
  }
});

// ---------- Categories ----------
adminRouter.get('/categories', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        description: categories.description,
        imageUrl: categories.imageUrl,
        sortOrder: categories.sortOrder,
        isActive: categories.isActive,
        productCount: sql<number>`(SELECT count(*)::int FROM products p WHERE p.category_id = categories.id)`,
      })
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin categories list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load categories.' } });
  }
});

adminRouter.post('/categories', async (req: AuthRequest, res) => {
  const parsed = parseBody(categorySchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const slug = slugify(parsed.data.slug || parsed.data.name);
    const [created] = await db
      .insert(categories)
      .values({
        name: parsed.data.name,
        slug,
        description: parsed.data.description || null,
        imageUrl: parsed.data.imageUrl && isSafeImageUrl(parsed.data.imageUrl) ? parsed.data.imageUrl : null,
        sortOrder: parsed.data.sortOrder ?? 0,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: created.id,
      afterJson: { name: created.name, isActive: created.isActive },
    });

    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create category failed', err);
    res.status(400).json({ error: { code: 'CREATE_FAILED', message: 'Category name or slug already exists.' } });
  }
});

adminRouter.patch('/categories/:id', async (req: AuthRequest, res) => {
  const parsed = parseBody(categorySchema.partial(), req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [before] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Category not found.' } });
      return;
    }

    const [updated] = await db
      .update(categories)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.slug !== undefined ? { slug: slugify(parsed.data.slug) } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description || null } : {}),
        ...(parsed.data.imageUrl !== undefined
          ? { imageUrl: parsed.data.imageUrl && isSafeImageUrl(parsed.data.imageUrl) ? parsed.data.imageUrl : null }
          : {}),
        ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(categories.id, id))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'CATEGORY_UPDATED',
      entityType: 'category',
      entityId: id,
      beforeJson: { name: before.name, isActive: before.isActive },
      afterJson: { name: updated.name, isActive: updated.isActive },
    });

    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin update category failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update category.' } });
  }
});

// ---------- Products & Variants ----------
adminRouter.get('/products', async (req, res) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const conditions = [];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(or(ilike(products.name, pattern), ilike(categories.name, pattern)));
    }

    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        name: products.name,
        slug: products.slug,
        shortDescription: products.shortDescription,
        description: products.description,
        benefits: products.benefits,
        searchKeywords: products.searchKeywords,
        isFeatured: products.isFeatured,
        isActive: products.isActive,
        soldCount: products.soldCount,
        imageUrl: productImages.url,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(productImages, and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(products.updatedAt));

    const ids = rows.map((r) => r.id);
    const vars = ids.length
      ? await db
          .select()
          .from(productVariants)
          .where(inArray(productVariants.productId, ids))
          .orderBy(asc(productVariants.sortOrder))
      : [];

    const data = rows.map((r) => ({
      ...r,
      imageUrl: r.imageUrl ?? null,
      variants: vars
        .filter((v) => v.productId === r.id)
        .map((v) => ({
          ...v,
          discountPercent: computeDiscountPercent(v.mrpPaise, v.sellingPricePaise),
        })),
    }));

    res.json({ data });
  } catch (err) {
    logger.error('Admin products list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load products.' } });
  }
});

adminRouter.post('/products', async (req: AuthRequest, res) => {
  const parsed = parseBody(productInputSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }

  // Ensure sellingPrice <= MRP
  for (const v of parsed.data.variants) {
    if (v.sellingPriceRupees > v.mrpRupees) {
      res.status(400).json({
        error: { code: 'INVALID_PRICE', message: `Selling price cannot exceed MRP for variant "${v.label}".` },
      });
      return;
    }
  }

  try {
    const created = await db.transaction(async (tx) => {
      const slug = `${slugify(parsed.data.slug || parsed.data.name)}-${crypto.randomBytes(2).toString('hex')}`;
      const [prod] = await tx
        .insert(products)
        .values({
          categoryId: parsed.data.categoryId,
          name: parsed.data.name,
          slug,
          shortDescription: parsed.data.shortDescription || null,
          description: parsed.data.description,
          benefits: parsed.data.benefits ?? [],
          searchKeywords: parsed.data.searchKeywords || null,
          isFeatured: Boolean(parsed.data.isFeatured),
          isActive: parsed.data.isActive ?? true,
        })
        .returning();

      if (parsed.data.imageUrl && isSafeImageUrl(parsed.data.imageUrl)) {
        await tx.insert(productImages).values({
          productId: prod.id,
          url: parsed.data.imageUrl,
          altText: prod.name,
          isPrimary: true,
          sortOrder: 0,
        });
      }

      const insertedVariants = [];
      for (let i = 0; i < parsed.data.variants.length; i++) {
        const v = parsed.data.variants[i];
        const [iv] = await tx
          .insert(productVariants)
          .values({
            productId: prod.id,
            sku: v.sku.trim().toUpperCase(),
            label: v.label,
            mrpPaise: rupeesToPaise(v.mrpRupees),
            sellingPricePaise: rupeesToPaise(v.sellingPriceRupees),
            stockQty: v.stockQty,
            lowStockThreshold: v.lowStockThreshold ?? 10,
            isDefault: i === 0 || Boolean(v.isDefault),
            isActive: v.isActive ?? true,
            sortOrder: i,
          })
          .returning();
        insertedVariants.push(iv);

        if (v.stockQty > 0) {
          await tx.insert(inventoryMovements).values({
            variantId: iv.id,
            actorUserId: req.user!.id,
            movementType: MOVEMENT_TYPES.INITIAL_STOCK,
            qtyDelta: v.stockQty,
            qtyAfter: v.stockQty,
            reason: 'Initial stock on product creation',
          });
        }
      }
      return { ...prod, variants: insertedVariants };
    });

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: created.id,
      afterJson: { name: created.name, variantCount: created.variants.length },
    });

    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create product failed', err);
    res.status(400).json({ error: { code: 'CREATE_FAILED', message: 'Check that variant SKUs are unique and all fields are valid.' } });
  }
});

adminRouter.patch('/products/:id', async (req: AuthRequest, res) => {
  const parsed = parseBody(productInputSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }

  for (const v of parsed.data.variants) {
    if (v.sellingPriceRupees > v.mrpRupees) {
      res.status(400).json({
        error: { code: 'INVALID_PRICE', message: `Selling price cannot exceed MRP for variant "${v.label}".` },
      });
      return;
    }
  }

  try {
    const productId = String(req.params['id']);
    const [before] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [prod] = await tx
        .update(products)
        .set({
          categoryId: parsed.data.categoryId,
          name: parsed.data.name,
          shortDescription: parsed.data.shortDescription || null,
          description: parsed.data.description,
          benefits: parsed.data.benefits ?? [],
          searchKeywords: parsed.data.searchKeywords || null,
          isFeatured: Boolean(parsed.data.isFeatured),
          isActive: parsed.data.isActive ?? before.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId))
        .returning();

      if (parsed.data.imageUrl !== undefined) {
        await tx.delete(productImages).where(and(eq(productImages.productId, productId), eq(productImages.isPrimary, true)));
        if (parsed.data.imageUrl && isSafeImageUrl(parsed.data.imageUrl)) {
          await tx.insert(productImages).values({
            productId,
            url: parsed.data.imageUrl,
            altText: prod.name,
            isPrimary: true,
            sortOrder: 0,
          });
        }
      }

      for (let i = 0; i < parsed.data.variants.length; i++) {
        const v = parsed.data.variants[i];
        if (v.id) {
          const [prevVar] = await tx
            .select()
            .from(productVariants)
            .where(and(eq(productVariants.id, v.id), eq(productVariants.productId, productId)))
            .limit(1);

          if (prevVar) {
            await tx
              .update(productVariants)
              .set({
                sku: v.sku.trim().toUpperCase(),
                label: v.label,
                mrpPaise: rupeesToPaise(v.mrpRupees),
                sellingPricePaise: rupeesToPaise(v.sellingPriceRupees),
                stockQty: v.stockQty,
                lowStockThreshold: v.lowStockThreshold ?? prevVar.lowStockThreshold,
                isDefault: i === 0 || Boolean(v.isDefault),
                isActive: v.isActive ?? prevVar.isActive,
                sortOrder: i,
                updatedAt: new Date(),
              })
              .where(eq(productVariants.id, v.id));

            if (prevVar.stockQty !== v.stockQty) {
              await tx.insert(inventoryMovements).values({
                variantId: v.id,
                actorUserId: req.user!.id,
                movementType: MOVEMENT_TYPES.ADMIN_ADJUSTMENT,
                qtyDelta: v.stockQty - prevVar.stockQty,
                qtyAfter: v.stockQty,
                reason: 'Updated in product editor',
              });
            }
          }
        } else {
          const [iv] = await tx
            .insert(productVariants)
            .values({
              productId,
              sku: v.sku.trim().toUpperCase(),
              label: v.label,
              mrpPaise: rupeesToPaise(v.mrpRupees),
              sellingPricePaise: rupeesToPaise(v.sellingPriceRupees),
              stockQty: v.stockQty,
              lowStockThreshold: v.lowStockThreshold ?? 10,
              isDefault: i === 0 || Boolean(v.isDefault),
              isActive: v.isActive ?? true,
              sortOrder: i,
            })
            .returning();

          if (v.stockQty > 0) {
            await tx.insert(inventoryMovements).values({
              variantId: iv.id,
              actorUserId: req.user!.id,
              movementType: MOVEMENT_TYPES.INITIAL_STOCK,
              qtyDelta: v.stockQty,
              qtyAfter: v.stockQty,
              reason: 'New variant added',
            });
          }
        }
      }
      return prod;
    });

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: productId,
      beforeJson: { name: before.name, isActive: before.isActive },
      afterJson: { name: updated.name, isActive: updated.isActive },
    });

    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin update product failed', err);
    res.status(400).json({ error: { code: 'UPDATE_FAILED', message: 'Unable to update product. Check variant SKUs.' } });
  }
});

adminRouter.patch('/products/:id/toggle', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [before] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } });
      return;
    }
    const [updated] = await db
      .update(products)
      .set({ isActive: !before.isActive, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: updated.isActive ? 'PRODUCT_ENABLED' : 'PRODUCT_DEACTIVATED',
      entityType: 'product',
      entityId: id,
      beforeJson: { isActive: before.isActive },
      afterJson: { isActive: updated.isActive },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin toggle product failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update status.' } });
  }
});

adminRouter.post('/variants/:variantId/stock', async (req: AuthRequest, res) => {
  const parsed = parseBody(stockAdjustmentSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const variantId = String(req.params['variantId']);
    const updated = await db.transaction(async (tx) => {
      const [v] = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
        .for('update');
      if (!v) throw new DomainError(404, 'NOT_FOUND', 'Variant not found.');
      const nextStock = v.stockQty + parsed.data.qtyDelta;
      if (nextStock < 0) {
        throw new DomainError(400, 'INVALID_STOCK', `Stock cannot drop below 0 (current: ${v.stockQty}).`);
      }
      const [row] = await tx
        .update(productVariants)
        .set({ stockQty: nextStock, updatedAt: new Date() })
        .where(eq(productVariants.id, variantId))
        .returning();
      await tx.insert(inventoryMovements).values({
        variantId,
        actorUserId: req.user!.id,
        movementType: parsed.data.movementType,
        qtyDelta: parsed.data.qtyDelta,
        qtyAfter: nextStock,
        reason: parsed.data.reason,
      });
      return { before: v.stockQty, row };
    });

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'STOCK_ADJUSTED',
      entityType: 'variant',
      entityId: variantId,
      beforeJson: { stockQty: updated.before },
      afterJson: { stockQty: updated.row.stockQty, reason: parsed.data.reason },
    });

    res.json({ data: updated.row });
  } catch (err) {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    logger.error('Stock adjustment failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to adjust stock.' } });
  }
});

// ---------- Orders ----------
adminRouter.get('/orders', async (req, res) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const paymentStatus = typeof req.query['paymentStatus'] === 'string' ? req.query['paymentStatus'] : '';

    const conditions = [];
    if (status && status !== 'ALL') conditions.push(eq(orders.orderStatus, status));
    if (paymentStatus && paymentStatus !== 'ALL') conditions.push(eq(orders.paymentStatus, paymentStatus));
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(orders.orderNumber, pattern),
          sql`${orders.customerSnapshot}->>'name' ILIKE ${pattern}`,
          sql`${orders.customerSnapshot}->>'email' ILIKE ${pattern}`,
        ),
      );
    }

    const rows = await db
      .select()
      .from(orders)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(orders.createdAt))
      .limit(200);

    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin orders list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load orders.' } });
  }
});

adminRouter.get('/orders/:id', async (req, res) => {
  try {
    const orderId = String(req.params['id']);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const history = await db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.createdAt));
    const orderPayments = await db.select().from(payments).where(eq(payments.orderId, order.id));
    res.json({ data: { ...order, items, history, payments: orderPayments } });
  } catch (err) {
    logger.error('Admin order detail failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load order.' } });
  }
});

adminRouter.patch('/orders/:id/status', async (req: AuthRequest, res) => {
  const parsed = parseBody(orderStatusUpdateSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const orderId = String(req.params['id']);
    const [before] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }

    const updated = await transitionOrderStatus({
      orderId,
      newStatus: parsed.data.status as OrderStatus,
      actorUserId: req.user!.id,
      note: parsed.data.note,
    });

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'order',
      entityId: orderId,
      beforeJson: { status: before.orderStatus },
      afterJson: { status: updated.orderStatus, note: parsed.data.note ?? null },
    });

    res.json({ data: updated });
  } catch (err) {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    logger.error('Admin order status update failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update order status.' } });
  }
});

adminRouter.post('/orders/:id/cod-collected', async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.params['id']);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }
    const [updated] = await db
      .update(orders)
      .set({ paymentStatus: PAYMENT_STATUS.COD_COLLECTED, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    await db
      .update(payments)
      .set({ status: PAYMENT_STATUS.COD_COLLECTED, verifiedVia: 'MANUAL_COD', updatedAt: new Date() })
      .where(eq(payments.orderId, orderId));

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'COD_PAYMENT_COLLECTED',
      entityType: 'order',
      entityId: orderId,
      beforeJson: { paymentStatus: order.paymentStatus },
      afterJson: { paymentStatus: PAYMENT_STATUS.COD_COLLECTED },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('COD collected update failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update payment status.' } });
  }
});

// ---------- Customers ----------
adminRouter.get('/customers', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        createdAt: users.createdAt,
        orderCount: sql<number>`(SELECT count(*)::int FROM orders o WHERE o.user_id = users.id AND o.order_status <> 'CANCELLED')`,
        totalSpentPaise: sql<number>`(SELECT coalesce(sum(o.grand_total_paise), 0)::int FROM orders o WHERE o.user_id = users.id AND o.order_status <> 'CANCELLED' AND o.order_status <> 'PENDING_PAYMENT')`,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin customers list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load customers.' } });
  }
});

adminRouter.get('/customers/:id/orders', async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, String(req.params['id'])))
      .orderBy(desc(orders.createdAt));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin customer orders failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load customer orders.' } });
  }
});

// ---------- Coupons ----------
adminRouter.get('/coupons', async (_req, res) => {
  try {
    const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin coupons list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load coupons.' } });
  }
});

adminRouter.post('/coupons', async (req: AuthRequest, res) => {
  const parsed = parseBody(couponInputSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const code = parsed.data.code.trim().toUpperCase();
    const discountValue =
      parsed.data.discountType === 'FIXED'
        ? rupeesToPaise(parsed.data.discountValue)
        : Math.min(100, Math.round(parsed.data.discountValue));

    const [created] = await db
      .insert(coupons)
      .values({
        code,
        title: parsed.data.title,
        description: parsed.data.description || null,
        discountType: parsed.data.discountType,
        discountValue,
        maxDiscountPaise: parsed.data.maxDiscountRupees ? rupeesToPaise(parsed.data.maxDiscountRupees) : null,
        minOrderPaise: rupeesToPaise(parsed.data.minOrderRupees ?? 0),
        usageLimitTotal: parsed.data.usageLimitTotal ?? null,
        usageLimitPerUser: parsed.data.usageLimitPerUser ?? null,
        startsAt: new Date(parsed.data.startsAt),
        expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
        isActive: parsed.data.isActive ?? true,
        createdBy: req.user!.id,
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'COUPON_CREATED',
      entityType: 'coupon',
      entityId: created.id,
      afterJson: { code: created.code, discountType: created.discountType },
    });

    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create coupon failed', err);
    res.status(400).json({ error: { code: 'CREATE_FAILED', message: 'Coupon code already exists or dates are invalid.' } });
  }
});

adminRouter.patch('/coupons/:id/toggle', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [before] = await db.select().from(coupons).where(eq(coupons.id, id)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coupon not found.' } });
      return;
    }
    const [updated] = await db
      .update(coupons)
      .set({ isActive: !before.isActive, updatedAt: new Date() })
      .where(eq(coupons.id, id))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: updated.isActive ? 'COUPON_ENABLED' : 'COUPON_DISABLED',
      entityType: 'coupon',
      entityId: id,
      afterJson: { code: updated.code, isActive: updated.isActive },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin toggle coupon failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update coupon.' } });
  }
});

// ---------- Reports & Exports ----------
function parseReportQuery(query: Record<string, unknown>) {
  const rawRange = String(query['range'] ?? 'daily');
  const range: 'daily' | 'weekly' | 'monthly' =
    rawRange === 'weekly' || rawRange === 'monthly' ? rawRange : 'daily';
  const from = typeof query['from'] === 'string' && query['from'] ? new Date(query['from']) : undefined;
  const to =
    typeof query['to'] === 'string' && query['to']
      ? new Date(`${query['to']}T23:59:59.999Z`)
      : undefined;
  return { range, from: from && !isNaN(from.getTime()) ? from : undefined, to: to && !isNaN(to.getTime()) ? to : undefined };
}

adminRouter.get('/reports/sales', async (req, res) => {
  try {
    const data = await getSalesReportData(parseReportQuery(req.query as Record<string, unknown>));
    res.json({ data });
  } catch (err) {
    logger.error('Sales report failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to generate sales report.' } });
  }
});

adminRouter.get('/reports/export/xlsx', async (req, res) => {
  try {
    const data = await getSalesReportData(parseReportQuery(req.query as Record<string, unknown>));
    const buffer = await generateSalesExcelBuffer(data);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="yellomart-sales-${data.range}-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    );
    res.send(buffer);
  } catch (err) {
    logger.error('Excel export failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to export Excel report.' } });
  }
});

adminRouter.get('/reports/export/pdf', async (req, res) => {
  try {
    const data = await getSalesReportData(parseReportQuery(req.query as Record<string, unknown>));
    const buffer = await generateSalesPdfBuffer(data);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="yellomart-sales-${data.range}-${new Date().toISOString().slice(0, 10)}.pdf"`,
    );
    res.send(buffer);
  } catch (err) {
    logger.error('PDF export failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to export PDF report.' } });
  }
});

// ---------- Notifications (WhatsApp Logs & Retry) ----------
adminRouter.get('/notifications', async (_req, res) => {
  try {
    const events = await db
      .select()
      .from(notificationEvents)
      .orderBy(desc(notificationEvents.createdAt))
      .limit(100);

    const ids = events.map((e) => e.id);
    const attempts = ids.length
      ? await db
          .select()
          .from(notificationAttempts)
          .where(inArray(notificationAttempts.notificationEventId, ids))
          .orderBy(desc(notificationAttempts.createdAt))
      : [];

    res.json({
      data: {
        mode: getActiveWhatsAppMode(),
        liveConfigured: isWhatsAppLiveConfigured(),
        events: events.map((e) => ({
          ...e,
          attempts: attempts.filter((a) => a.notificationEventId === e.id),
        })),
      },
    });
  } catch (err) {
    logger.error('Admin notifications list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load notifications.' } });
  }
});

adminRouter.post('/notifications/:id/retry', async (req: AuthRequest, res) => {
  try {
    await dispatchNotificationEvent(String(req.params['id']));
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'NOTIFICATION_RETRIED',
      entityType: 'notification_event',
      entityId: String(req.params['id']),
    });
    res.json({ data: { ok: true } });
  } catch (err) {
    logger.error('Notification retry failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to retry notification.' } });
  }
});

// ---------- Activity Logs ----------
adminRouter.get('/activity-logs', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: adminActivityLogs.id,
        action: adminActivityLogs.action,
        entityType: adminActivityLogs.entityType,
        entityId: adminActivityLogs.entityId,
        beforeJson: adminActivityLogs.beforeJson,
        afterJson: adminActivityLogs.afterJson,
        createdAt: adminActivityLogs.createdAt,
        actorName: users.fullName,
        actorEmail: users.email,
      })
      .from(adminActivityLogs)
      .innerJoin(users, eq(adminActivityLogs.actorUserId, users.id))
      .orderBy(desc(adminActivityLogs.createdAt))
      .limit(100);
    res.json({ data: rows });
  } catch (err) {
    logger.error('Activity logs list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load activity logs.' } });
  }
});

// ---------- Store Settings & Delivery Slots ----------
adminRouter.get('/settings', async (_req, res) => {
  try {
    const [settings] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
    const slots = await db.select().from(deliverySlots).orderBy(asc(deliverySlots.sortOrder));
    res.json({
      data: {
        settings: settings ?? null,
        deliverySlots: slots,
        integrations: {
          razorpayConfigured: isRazorpayConfigured(),
          razorpayMode: env.razorpayKeyId.startsWith('rzp_live_') ? 'LIVE' : isRazorpayConfigured() ? 'TEST' : 'NOT_CONFIGURED',
          whatsappMode: getActiveWhatsAppMode(),
          whatsappLiveConfigured: isWhatsAppLiveConfigured(),
          storageMode: process.env['STORAGE_MODE'] ?? 'local',
        },
      },
    });
  } catch (err) {
    logger.error('Admin settings load failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load settings.' } });
  }
});

adminRouter.patch('/settings', async (req: AuthRequest, res) => {
  const parsed = parseBody(storeSettingsSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const [updated] = await db
      .insert(storeSettings)
      .values({
        id: 1,
        storeName: parsed.data.storeName,
        supportPhone: parsed.data.supportPhone || '',
        supportEmail: parsed.data.supportEmail || '',
        ownerWhatsappPhone: parsed.data.ownerWhatsappPhone || '',
        deliveryFeePaise: rupeesToPaise(parsed.data.deliveryFeeRupees),
        freeDeliveryThresholdPaise: rupeesToPaise(parsed.data.freeDeliveryThresholdRupees),
        codEnabled: parsed.data.codEnabled,
        codMaxOrderPaise: parsed.data.codMaxOrderRupees ? rupeesToPaise(parsed.data.codMaxOrderRupees) : null,
        defaultLowStockThreshold: parsed.data.defaultLowStockThreshold,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: storeSettings.id,
        set: {
          storeName: parsed.data.storeName,
          supportPhone: parsed.data.supportPhone || '',
          supportEmail: parsed.data.supportEmail || '',
          ownerWhatsappPhone: parsed.data.ownerWhatsappPhone || '',
          deliveryFeePaise: rupeesToPaise(parsed.data.deliveryFeeRupees),
          freeDeliveryThresholdPaise: rupeesToPaise(parsed.data.freeDeliveryThresholdRupees),
          codEnabled: parsed.data.codEnabled,
          codMaxOrderPaise: parsed.data.codMaxOrderRupees ? rupeesToPaise(parsed.data.codMaxOrderRupees) : null,
          defaultLowStockThreshold: parsed.data.defaultLowStockThreshold,
          updatedAt: new Date(),
        },
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'SETTINGS_UPDATED',
      entityType: 'store_settings',
      entityId: '1',
      afterJson: { storeName: updated.storeName, codEnabled: updated.codEnabled },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin settings update failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update settings.' } });
  }
});

adminRouter.post('/delivery-slots', async (req: AuthRequest, res) => {
  const parsed = parseBody(deliverySlotSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const [created] = await db
      .insert(deliverySlots)
      .values({
        label: parsed.data.label,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        maxOrdersPerDay: parsed.data.maxOrdersPerDay ?? null,
        isActive: parsed.data.isActive ?? true,
        sortOrder: parsed.data.sortOrder ?? 10,
      })
      .returning();
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create slot failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to add delivery slot.' } });
  }
});

adminRouter.patch('/delivery-slots/:id/toggle', async (req, res) => {
  try {
    const id = String(req.params['id']);
    const [existing] = await db.select().from(deliverySlots).where(eq(deliverySlots.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Slot not found.' } });
      return;
    }
    const [updated] = await db
      .update(deliverySlots)
      .set({ isActive: !existing.isActive })
      .where(eq(deliverySlots.id, id))
      .returning();
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin toggle slot failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update slot.' } });
  }
});

adminRouter.patch('/delivery-slots/:id', async (req: AuthRequest, res) => {
  const parsed = parseBody(deliverySlotSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [existing] = await db.select().from(deliverySlots).where(eq(deliverySlots.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Slot not found.' } });
      return;
    }
    const [updated] = await db
      .update(deliverySlots)
      .set({
        label: parsed.data.label,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        maxOrdersPerDay: parsed.data.maxOrdersPerDay ?? null,
        isActive: parsed.data.isActive ?? existing.isActive,
        sortOrder: parsed.data.sortOrder ?? existing.sortOrder,
      })
      .where(eq(deliverySlots.id, id))
      .returning();
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DELIVERY_SLOT_UPDATED',
      entityType: 'delivery_slot',
      entityId: id,
      afterJson: { label: updated.label, startTime: updated.startTime, endTime: updated.endTime },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin edit slot failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update delivery slot.' } });
  }
});

adminRouter.delete('/delivery-slots/:id', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [deleted] = await db.delete(deliverySlots).where(eq(deliverySlots.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Slot not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DELIVERY_SLOT_DELETED',
      entityType: 'delivery_slot',
      entityId: id,
      beforeJson: { label: deleted.label },
    });
    res.json({ data: { id: deleted.id } });
  } catch (err) {
    logger.error('Admin delete slot failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to delete delivery slot.' } });
  }
});
