import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminActivityLogs,
  categories,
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
  products,
  productVariants,
  storeSettings,
  supportTickets,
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
import { computeDiscountPercent, paiseToRupees, rupeesToPaise, slugify } from '../../shared/pricing.ts';
import { MOVEMENT_TYPES, PAYMENT_STATUS, ROLE_CODES, type OrderStatus } from '../../shared/constants.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { isSafeImageUrl, safeCellForSpreadsheet } from '../utils/crypto.ts';
import { env, isRazorpayConfigured, isWhatsAppLiveConfigured } from '../config/env.ts';
import {
  connectEvolutionInstance,
  EvolutionError,
  getActiveWhatsAppMode,
  getEvolutionQr,
  getEvolutionStatus,
  normalizeIndianPhone,
  sendEvolutionText,
} from '../integrations/whatsapp.ts';
import { recordAdminActivity } from '../services/audit.service.ts';
import { dispatchNotificationEvent } from '../services/notification.service.ts';
import { DomainError, transitionOrderStatus } from '../services/order.service.ts';
import {
  generateSalesExcelBuffer,
  generateSalesPdfBuffer,
  getSalesReportData,
} from '../services/report.service.ts';
import { logger } from '../utils/logger.ts';
import { adminOpsRouter } from './admin-ops.ts';
import { demoAdminGuard } from '../config/demo.ts';

export const adminRouter = Router();

// Protect every admin route
adminRouter.use(requireAuth, requireRole([ROLE_CODES.OWNER_ADMIN, ROLE_CODES.STAFF_MANAGER]));
// Public demo account: block actions that could touch the owner's WhatsApp, settings or storage.
adminRouter.use(demoAdminGuard);
adminRouter.use(adminOpsRouter);

const uploadsRoot = path.resolve(process.cwd(), 'uploads');

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Images are held in memory, then stored in Vercel Blob (production) or ./uploads (local dev).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES[file.mimetype]) {
      cb(new Error('Only JPG, PNG, and WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const okExt = ext === '.xlsx' || ext === '.csv';
    const okMime =
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/csv' ||
      file.mimetype === 'application/octet-stream';
    if (!okExt && !okMime) {
      cb(new Error('Only .xlsx and .csv files are supported.'));
      return;
    }
    cb(null, true);
  },
});

const driverSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().email().optional().or(z.literal('')),
  vehicleType: z.enum(['EV_SCOOTER', 'BIKE', 'VAN']).default('EV_SCOOTER'),
  vehicleNumber: z.string().trim().min(3).max(32),
  zone: z.string().trim().min(2).max(80).default('Central Zone'),
  status: z.enum(['AVAILABLE', 'ON_DELIVERY', 'OFF_DUTY']).default('AVAILABLE'),
  isActive: z.boolean().optional(),
  ratingTenths: z.number().int().min(10).max(50).optional(),
});

const supportUpdateSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REFUNDED', 'CLOSED']).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  refundAmountRupees: z.number().min(0).max(1000000).nullable().optional(),
  adminNote: z.string().trim().max(1000).nullable().optional(),
});

function csvEscape(val: unknown): string {
  const safe = String(safeCellForSpreadsheet(val));
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i++;
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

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
adminRouter.post('/upload', upload.single('image'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: { code: 'NO_FILE', message: 'Please choose an image file (JPG, PNG, WebP, max 5MB).' } });
    return;
  }
  const ext = ALLOWED_MIMES[req.file.mimetype] ?? '.jpg';
  const fileName = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  try {
    if (env.storageMode === 'blob') {
      const { put } = await import('@vercel/blob');
      const blob = await put(`products/${fileName}`, req.file.buffer, {
        access: 'public',
        contentType: req.file.mimetype,
      });
      res.status(201).json({ data: { url: blob.url } });
      return;
    }
    await fs.promises.mkdir(uploadsRoot, { recursive: true });
    await fs.promises.writeFile(path.join(uploadsRoot, fileName), req.file.buffer);
    res.status(201).json({ data: { url: `/uploads/${fileName}` } });
  } catch (err) {
    logger.error('Image upload failed', err);
    res.status(500).json({ error: { code: 'UPLOAD_FAILED', message: 'Could not store the image. Please try again.' } });
  }
});

// ---------- Overview Dashboard ----------
adminRouter.get('/overview', async (_req, res) => {
  try {
    const report = await getSalesReportData({ range: 'daily' });
    const [
      recentOrders,
      recentActivity,
      [{ totalProductsCount }],
      [{ totalVariantsCount }],
      [{ activeCouponsCount }],
      driverStatusRows,
      supportTypeRows,
      supportOpenRows,
      [{ totalRefundedPaise }],
    ] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)).limit(8),
      db
        .select({
          id: adminActivityLogs.id,
          action: adminActivityLogs.action,
          entityType: adminActivityLogs.entityType,
          entityId: adminActivityLogs.entityId,
          createdAt: adminActivityLogs.createdAt,
          actorName: users.fullName,
        })
        .from(adminActivityLogs)
        .innerJoin(users, eq(adminActivityLogs.actorUserId, users.id))
        .orderBy(desc(adminActivityLogs.createdAt))
        .limit(8),
      db.select({ totalProductsCount: sql<number>`count(*)::int` }).from(products).where(eq(products.isActive, true)),
      db.select({ totalVariantsCount: sql<number>`count(*)::int` }).from(productVariants).where(eq(productVariants.isActive, true)),
      db.select({ activeCouponsCount: sql<number>`count(*)::int` }).from(coupons).where(eq(coupons.isActive, true)),
      db
        .select({ status: deliveryDrivers.status, count: sql<number>`count(*)::int` })
        .from(deliveryDrivers)
        .where(eq(deliveryDrivers.isActive, true))
        .groupBy(deliveryDrivers.status),
      db
        .select({ type: supportTickets.type, count: sql<number>`count(*)::int` })
        .from(supportTickets)
        .groupBy(supportTickets.type),
      db
        .select({ status: supportTickets.status, count: sql<number>`count(*)::int` })
        .from(supportTickets)
        .groupBy(supportTickets.status),
      db
        .select({ totalRefundedPaise: sql<number>`coalesce(sum(${supportTickets.refundAmountPaise}), 0)::int` })
        .from(supportTickets)
        .where(eq(supportTickets.status, 'REFUNDED')),
    ]);

    const driverMap: Record<string, number> = {};
    let totalDrivers = 0;
    for (const r of driverStatusRows) {
      driverMap[r.status] = r.count;
      totalDrivers += r.count;
    }

    const supportStatusMap: Record<string, number> = {};
    let totalTickets = 0;
    for (const r of supportOpenRows) {
      supportStatusMap[r.status] = r.count;
      totalTickets += r.count;
    }
    const supportTypeMap: Record<string, number> = {};
    for (const r of supportTypeRows) {
      supportTypeMap[r.type] = r.count;
    }

    res.json({
      data: {
        totals: report.totals,
        customerCount: report.customerCount,
        lowStockCount: report.lowStock.length,
        totalProductsCount,
        totalVariantsCount,
        activeCouponsCount,
        timeSeries: report.timeSeries,
        bestSellers: report.bestSellers,
        byCategory: report.byCategory,
        lowStock: report.lowStock,
        orderStatusCounts: report.orderStatusCounts,
        paymentBreakdown: report.paymentBreakdown,
        recentOrders,
        recentActivity,
        driverStats: {
          total: totalDrivers,
          available: driverMap['AVAILABLE'] ?? 0,
          onDelivery: driverMap['ON_DELIVERY'] ?? 0,
          offDuty: driverMap['OFF_DUTY'] ?? 0,
        },
        supportStats: {
          total: totalTickets,
          open: (supportStatusMap['OPEN'] ?? 0) + (supportStatusMap['IN_PROGRESS'] ?? 0),
          resolved: (supportStatusMap['RESOLVED'] ?? 0) + (supportStatusMap['REFUNDED'] ?? 0) + (supportStatusMap['CLOSED'] ?? 0),
          refunds: supportTypeMap['REFUND'] ?? 0,
          complaints: supportTypeMap['COMPLAINT'] ?? 0,
          queries: (supportTypeMap['QUERY'] ?? 0) + (supportTypeMap['SUPPORT'] ?? 0),
          totalRefundedPaise,
        },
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

// ---------- Bulk Products & Stocks Import / Export ----------
adminRouter.get('/products/export', async (req, res) => {
  try {
    const format = String(req.query['format'] ?? 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const rows = await db
      .select({
        sku: productVariants.sku,
        productName: products.name,
        categoryName: categories.name,
        variantLabel: productVariants.label,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        stockQty: productVariants.stockQty,
        lowStockThreshold: productVariants.lowStockThreshold,
        isActive: productVariants.isActive,
        productActive: products.isActive,
        shortDescription: products.shortDescription,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(asc(categories.name), asc(products.name), asc(productVariants.sortOrder));

    const headers = [
      'sku',
      'product_name',
      'category',
      'variant_label',
      'mrp_rupees',
      'selling_price_rupees',
      'stock_qty',
      'low_stock_threshold',
      'is_active',
      'short_description',
    ];

    const records = rows.map((r) => ({
      sku: r.sku,
      product_name: r.productName,
      category: r.categoryName,
      variant_label: r.variantLabel,
      mrp_rupees: paiseToRupees(r.mrpPaise),
      selling_price_rupees: paiseToRupees(r.sellingPricePaise),
      stock_qty: r.stockQty,
      low_stock_threshold: r.lowStockThreshold,
      is_active: r.isActive && r.productActive ? 'TRUE' : 'FALSE',
      short_description: r.shortDescription ?? '',
    }));

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const lines = [
        headers.join(','),
        ...records.map((rec) => headers.map((h) => csvEscape(rec[h as keyof typeof rec])).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="yellomart-products-stock-${stamp}.csv"`);
      res.send(lines.join('\r\n'));
      return;
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'YelloMart Operations';
    wb.created = new Date();
    const ws = wb.addWorksheet('Products & Stock');
    ws.columns = headers.map((h) => ({ header: h, key: h, width: h === 'product_name' || h === 'short_description' ? 30 : 18 }));
    for (const rec of records) {
      ws.addRow({
        sku: safeCellForSpreadsheet(rec.sku),
        product_name: safeCellForSpreadsheet(rec.product_name),
        category: safeCellForSpreadsheet(rec.category),
        variant_label: safeCellForSpreadsheet(rec.variant_label),
        mrp_rupees: rec.mrp_rupees,
        selling_price_rupees: rec.selling_price_rupees,
        stock_qty: rec.stock_qty,
        low_stock_threshold: rec.low_stock_threshold,
        is_active: rec.is_active,
        short_description: safeCellForSpreadsheet(rec.short_description),
      });
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="yellomart-products-stock-${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    logger.error('Admin products export failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to export products and stock.' } });
  }
});

adminRouter.get('/products/import-template', async (_req, res) => {
  try {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Import Template');
    ws.columns = [
      { header: 'sku', key: 'sku', width: 18 },
      { header: 'product_name', key: 'product_name', width: 28 },
      { header: 'category', key: 'category', width: 22 },
      { header: 'variant_label', key: 'variant_label', width: 16 },
      { header: 'mrp_rupees', key: 'mrp_rupees', width: 14 },
      { header: 'selling_price_rupees', key: 'selling_price_rupees', width: 20 },
      { header: 'stock_qty', key: 'stock_qty', width: 12 },
      { header: 'low_stock_threshold', key: 'low_stock_threshold', width: 20 },
      { header: 'is_active', key: 'is_active', width: 12 },
      { header: 'short_description', key: 'short_description', width: 32 },
    ];
    ws.addRow({
      sku: 'YM-SAMPLE-500G',
      product_name: 'Organic Jaggery Powder',
      category: 'Groceries',
      variant_label: '500 g',
      mrp_rupees: 120,
      selling_price_rupees: 99,
      stock_qty: 40,
      low_stock_threshold: 10,
      is_active: 'TRUE',
      short_description: 'Unrefined cane jaggery powder',
    });
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="yellomart-import-template.xlsx"');
    res.send(buf);
  } catch (err) {
    logger.error('Admin template download failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to generate import template.' } });
  }
});

adminRouter.post('/products/import', memoryUpload.single('file'), async (req: AuthRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: { code: 'NO_FILE', message: 'Upload a .xlsx or .csv file to import.' } });
    return;
  }

  try {
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    let parsedRows: Array<Record<string, string>> = [];

    if (ext === '.csv' || req.file.mimetype.includes('csv')) {
      const matrix = parseCsvRows(req.file.buffer.toString('utf8'));
      if (matrix.length < 2) {
        res.status(400).json({ error: { code: 'EMPTY_FILE', message: 'CSV file must contain a header row and at least one data row.' } });
        return;
      }
      const header = matrix[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
      parsedRows = matrix.slice(1).map((r) => {
        const obj: Record<string, string> = {};
        header.forEach((col, idx) => {
          obj[col] = (r[idx] ?? '').trim();
        });
        return obj;
      });
    } else {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(req.file.buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
      const ws = wb.worksheets[0];
      if (!ws || ws.rowCount < 2) {
        res.status(400).json({ error: { code: 'EMPTY_FILE', message: 'Spreadsheet must have a header row and at least one data row.' } });
        return;
      }
      const headerRow = ws.getRow(1);
      const headers: string[] = [];
      headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        headers[colNumber] = String(cell.value ?? '').trim().toLowerCase().replace(/\s+/g, '_');
      });
      for (let r = 2; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const obj: Record<string, string> = {};
        let hasValue = false;
        headers.forEach((h, colNumber) => {
          if (!h) return;
          const rawVal = row.getCell(colNumber).value;
          const valStr =
            rawVal && typeof rawVal === 'object' && 'result' in rawVal
              ? String((rawVal as { result?: unknown }).result ?? '')
              : rawVal && typeof rawVal === 'object' && 'text' in rawVal
                ? String((rawVal as { text?: unknown }).text ?? '')
                : String(rawVal ?? '');
          const trimmed = valStr.trim();
          if (trimmed) hasValue = true;
          obj[h] = trimmed;
        });
        if (hasValue) parsedRows.push(obj);
      }
    }

    if (parsedRows.length > 1000) {
      res.status(400).json({ error: { code: 'TOO_MANY_ROWS', message: 'Maximum 1,000 rows per import batch.' } });
      return;
    }

    const allCats = await db.select().from(categories);
    const catByName = new Map(allCats.map((c) => [c.name.trim().toLowerCase(), c]));
    const catBySlug = new Map(allCats.map((c) => [c.slug.trim().toLowerCase(), c]));

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: Array<{ row: number; sku: string; reason: string }> = [];

    for (let i = 0; i < parsedRows.length; i++) {
      const rowNum = i + 2;
      const r = parsedRows[i];
      const sku = (r['sku'] || '').trim().toUpperCase();
      if (!sku) {
        skipped++;
        errors.push({ row: rowNum, sku: '(blank)', reason: 'Missing SKU.' });
        continue;
      }

      const mrpRupees = Number(r['mrp_rupees']);
      const sellingRupees = Number(r['selling_price_rupees']);
      const stockQty = Number(r['stock_qty']);
      const thresholdRaw = r['low_stock_threshold'];
      const lowStockThreshold = thresholdRaw !== undefined && thresholdRaw !== '' ? Math.round(Number(thresholdRaw)) : 10;
      const isActiveRaw = (r['is_active'] ?? 'TRUE').toUpperCase();
      const isActive = isActiveRaw !== 'FALSE' && isActiveRaw !== '0' && isActiveRaw !== 'NO';

      if (!Number.isFinite(mrpRupees) || mrpRupees < 0 || !Number.isFinite(sellingRupees) || sellingRupees < 0) {
        skipped++;
        errors.push({ row: rowNum, sku, reason: 'Invalid MRP or selling price.' });
        continue;
      }
      if (sellingRupees > mrpRupees) {
        skipped++;
        errors.push({ row: rowNum, sku, reason: 'Selling price cannot exceed MRP.' });
        continue;
      }
      if (!Number.isFinite(stockQty) || stockQty < 0) {
        skipped++;
        errors.push({ row: rowNum, sku, reason: 'Stock quantity must be 0 or greater.' });
        continue;
      }

      const cleanStock = Math.round(stockQty);
      const mrpPaise = rupeesToPaise(mrpRupees);
      const sellingPricePaise = rupeesToPaise(sellingRupees);

      try {
        await db.transaction(async (tx) => {
          const [existingVar] = await tx
            .select()
            .from(productVariants)
            .where(eq(productVariants.sku, sku))
            .limit(1);

          if (existingVar) {
            await tx
              .update(productVariants)
              .set({
                ...(r['variant_label'] ? { label: r['variant_label'] } : {}),
                mrpPaise,
                sellingPricePaise,
                stockQty: cleanStock,
                lowStockThreshold: Number.isFinite(lowStockThreshold) && lowStockThreshold >= 0 ? lowStockThreshold : existingVar.lowStockThreshold,
                isActive,
                updatedAt: new Date(),
              })
              .where(eq(productVariants.id, existingVar.id));

            if (existingVar.stockQty !== cleanStock) {
              await tx.insert(inventoryMovements).values({
                variantId: existingVar.id,
                actorUserId: req.user!.id,
                movementType: MOVEMENT_TYPES.ADMIN_ADJUSTMENT,
                qtyDelta: cleanStock - existingVar.stockQty,
                qtyAfter: cleanStock,
                reason: `Bulk import (${req.file!.originalname})`,
              });
            }
            updated++;
            return;
          }

          // New SKU → requires product_name & valid category
          const productName = (r['product_name'] || '').trim();
          const categoryKey = (r['category'] || '').trim().toLowerCase();
          const cat = catByName.get(categoryKey) ?? catBySlug.get(slugify(categoryKey));
          if (!productName || !cat) {
            throw new Error(`New SKU requires valid product_name and existing category (got "${r['category'] || ''}").`);
          }

          const [existingProd] = await tx
            .select()
            .from(products)
            .where(and(eq(products.categoryId, cat.id), ilike(products.name, productName)))
            .limit(1);

          let targetProductId = existingProd?.id;
          if (!targetProductId) {
            const [createdProd] = await tx
              .insert(products)
              .values({
                categoryId: cat.id,
                name: productName,
                slug: `${slugify(productName)}-${crypto.randomBytes(2).toString('hex')}`,
                shortDescription: r['short_description'] || null,
                description: r['short_description'] || `${productName} fresh stock imported via bulk catalogue manager.`,
                benefits: ['Quality checked', 'Store fresh'],
                isFeatured: false,
                isActive,
              })
              .returning();
            targetProductId = createdProd.id;
          }

          const [newVar] = await tx
            .insert(productVariants)
            .values({
              productId: targetProductId,
              sku,
              label: r['variant_label'] || 'Standard',
              mrpPaise,
              sellingPricePaise,
              stockQty: cleanStock,
              lowStockThreshold: Number.isFinite(lowStockThreshold) && lowStockThreshold >= 0 ? lowStockThreshold : 10,
              isDefault: !existingProd,
              isActive,
              sortOrder: existingProd ? 5 : 0,
            })
            .returning();

          if (cleanStock > 0) {
            await tx.insert(inventoryMovements).values({
              variantId: newVar.id,
              actorUserId: req.user!.id,
              movementType: MOVEMENT_TYPES.INITIAL_STOCK,
              qtyDelta: cleanStock,
              qtyAfter: cleanStock,
              reason: `Bulk import (${req.file!.originalname})`,
            });
          }
          created++;
        });
      } catch (rowErr) {
        skipped++;
        errors.push({
          row: rowNum,
          sku,
          reason: rowErr instanceof Error ? rowErr.message : 'Unable to save row.',
        });
      }
    }

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'PRODUCTS_BULK_IMPORTED',
      entityType: 'product_bulk_import',
      afterJson: {
        filename: req.file.originalname,
        totalRows: parsedRows.length,
        created,
        updated,
        skipped,
      },
    });

    res.json({
      data: {
        totalRows: parsedRows.length,
        created,
        updated,
        skipped,
        errors: errors.slice(0, 30),
      },
    });
  } catch (err) {
    logger.error('Admin bulk product import failed', err);
    res.status(400).json({ error: { code: 'IMPORT_FAILED', message: err instanceof Error ? err.message : 'Failed to parse uploaded file.' } });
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

adminRouter.get('/orders/export', async (req, res) => {
  try {
    const format = String(req.query['format'] ?? 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const rows = await db
      .select()
      .from(orders)
      .where(status && status !== 'ALL' ? eq(orders.orderStatus, status) : undefined)
      .orderBy(desc(orders.createdAt))
      .limit(1000);

    const headers = [
      'order_number',
      'date',
      'customer_name',
      'customer_email',
      'customer_phone',
      'city',
      'payment_method',
      'payment_status',
      'order_status',
      'coupon_code',
      'subtotal_rupees',
      'discount_rupees',
      'delivery_fee_rupees',
      'grand_total_rupees',
    ];
    const records = rows.map((o) => ({
      order_number: o.orderNumber,
      date: new Date(o.createdAt).toISOString().slice(0, 10),
      customer_name: o.customerSnapshot.name,
      customer_email: o.customerSnapshot.email,
      customer_phone: o.customerSnapshot.phone ?? o.shippingAddressSnapshot.phone ?? '',
      city: o.shippingAddressSnapshot.city,
      payment_method: o.paymentMethod,
      payment_status: o.paymentStatus,
      order_status: o.orderStatus,
      coupon_code: o.couponCodeSnapshot ?? '',
      subtotal_rupees: paiseToRupees(o.subtotalSellingPaise),
      discount_rupees: paiseToRupees(o.couponDiscountPaise),
      delivery_fee_rupees: paiseToRupees(o.deliveryFeePaise),
      grand_total_rupees: paiseToRupees(o.grandTotalPaise),
    }));

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const lines = [
        headers.join(','),
        ...records.map((rec) => headers.map((h) => csvEscape(rec[h as keyof typeof rec])).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="yellomart-orders-${stamp}.csv"`);
      res.send(lines.join('\r\n'));
      return;
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'YelloMart Operations';
    const ws = wb.addWorksheet('Orders');
    ws.columns = headers.map((h) => ({ header: h, key: h, width: h === 'customer_email' ? 28 : 18 }));
    for (const rec of records) {
      ws.addRow({
        order_number: safeCellForSpreadsheet(rec.order_number),
        date: rec.date,
        customer_name: safeCellForSpreadsheet(rec.customer_name),
        customer_email: safeCellForSpreadsheet(rec.customer_email),
        customer_phone: safeCellForSpreadsheet(rec.customer_phone),
        city: safeCellForSpreadsheet(rec.city),
        payment_method: rec.payment_method,
        payment_status: rec.payment_status,
        order_status: rec.order_status,
        coupon_code: safeCellForSpreadsheet(rec.coupon_code),
        subtotal_rupees: rec.subtotal_rupees,
        discount_rupees: rec.discount_rupees,
        delivery_fee_rupees: rec.delivery_fee_rupees,
        grand_total_rupees: rec.grand_total_rupees,
      });
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="yellomart-orders-${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    logger.error('Admin orders export failed', err);
    res.status(500).json({ error: { code: 'EXPORT_ERROR', message: 'Unable to export orders.' } });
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
    const assignedDriver = order.assignedDriverId
      ? (await db.select().from(deliveryDrivers).where(eq(deliveryDrivers.id, order.assignedDriverId)).limit(1))[0] ?? null
      : null;
    res.json({ data: { ...order, items, history, payments: orderPayments, assignedDriver } });
  } catch (err) {
    logger.error('Admin order detail failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load order.' } });
  }
});

adminRouter.patch('/orders/:id/assign-driver', async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.params['id']);
    const rawDriverId = req.body?.driverId;
    const driverId = typeof rawDriverId === 'string' && rawDriverId.trim() ? rawDriverId.trim() : null;

    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }

    let driverName = 'Unassigned';
    if (driverId) {
      const [driver] = await db.select().from(deliveryDrivers).where(eq(deliveryDrivers.id, driverId)).limit(1);
      if (!driver) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Selected driver not found.' } });
        return;
      }
      driverName = driver.fullName;
      if (order.orderStatus === 'OUT_FOR_DELIVERY' && driver.status === 'AVAILABLE') {
        await db.update(deliveryDrivers).set({ status: 'ON_DELIVERY', updatedAt: new Date() }).where(eq(deliveryDrivers.id, driverId));
      }
    }

    const [updated] = await db
      .update(orders)
      .set({ assignedDriverId: driverId, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: driverId ? 'ORDER_DRIVER_ASSIGNED' : 'ORDER_DRIVER_UNASSIGNED',
      entityType: 'order',
      entityId: orderId,
      beforeJson: { assignedDriverId: order.assignedDriverId },
      afterJson: { assignedDriverId: driverId, driverName, orderNumber: order.orderNumber },
    });

    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin assign driver failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to assign driver.' } });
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

// ---------- Customers (excludes OWNER_ADMIN & STAFF_MANAGER) ----------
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
      .where(
        sql`NOT EXISTS (
          SELECT 1 FROM user_roles ur
          INNER JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = ${users.id}
            AND r.code IN ('OWNER_ADMIN', 'STAFF_MANAGER')
        )`,
      )
      .orderBy(desc(users.createdAt));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin customers list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load customers.' } });
  }
});

// ---------- Delivery Drivers ----------
adminRouter.get('/drivers', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: deliveryDrivers.id,
        fullName: deliveryDrivers.fullName,
        phone: deliveryDrivers.phone,
        email: deliveryDrivers.email,
        vehicleType: deliveryDrivers.vehicleType,
        vehicleNumber: deliveryDrivers.vehicleNumber,
        zone: deliveryDrivers.zone,
        status: deliveryDrivers.status,
        isActive: deliveryDrivers.isActive,
        completedDeliveries: deliveryDrivers.completedDeliveries,
        ratingTenths: deliveryDrivers.ratingTenths,
        joinedAt: deliveryDrivers.joinedAt,
        activeOrderCount: sql<number>`(SELECT count(*)::int FROM orders o WHERE o.assigned_driver_id = "delivery_drivers"."id" AND o.order_status NOT IN ('DELIVERED', 'CANCELLED'))`,
      })
      .from(deliveryDrivers)
      .orderBy(desc(deliveryDrivers.isActive), asc(deliveryDrivers.fullName));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Admin drivers list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load drivers.' } });
  }
});

adminRouter.post('/drivers', async (req: AuthRequest, res) => {
  const parsed = parseBody(driverSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const [created] = await db
      .insert(deliveryDrivers)
      .values({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        email: parsed.data.email || null,
        vehicleType: parsed.data.vehicleType,
        vehicleNumber: parsed.data.vehicleNumber.toUpperCase(),
        zone: parsed.data.zone,
        status: parsed.data.status,
        isActive: parsed.data.isActive ?? true,
        ratingTenths: parsed.data.ratingTenths ?? 48,
      })
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DRIVER_ADDED',
      entityType: 'delivery_driver',
      entityId: created.id,
      afterJson: { fullName: created.fullName, zone: created.zone, vehicleNumber: created.vehicleNumber },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create driver failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to add driver.' } });
  }
});

adminRouter.patch('/drivers/:id', async (req: AuthRequest, res) => {
  const parsed = parseBody(driverSchema.partial(), req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [before] = await db.select().from(deliveryDrivers).where(eq(deliveryDrivers.id, id)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Driver not found.' } });
      return;
    }
    const [updated] = await db
      .update(deliveryDrivers)
      .set({
        ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email || null } : {}),
        ...(parsed.data.vehicleType !== undefined ? { vehicleType: parsed.data.vehicleType } : {}),
        ...(parsed.data.vehicleNumber !== undefined ? { vehicleNumber: parsed.data.vehicleNumber.toUpperCase() } : {}),
        ...(parsed.data.zone !== undefined ? { zone: parsed.data.zone } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.ratingTenths !== undefined ? { ratingTenths: parsed.data.ratingTenths } : {}),
        updatedAt: new Date(),
      })
      .where(eq(deliveryDrivers.id, id))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DRIVER_UPDATED',
      entityType: 'delivery_driver',
      entityId: id,
      beforeJson: { status: before.status, zone: before.zone },
      afterJson: { status: updated.status, zone: updated.zone, isActive: updated.isActive },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin update driver failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update driver.' } });
  }
});

adminRouter.delete('/drivers/:id', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [deleted] = await db.delete(deliveryDrivers).where(eq(deliveryDrivers.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Driver not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DRIVER_REMOVED',
      entityType: 'delivery_driver',
      entityId: id,
      beforeJson: { fullName: deleted.fullName },
    });
    res.json({ data: { id: deleted.id } });
  } catch (err) {
    logger.error('Admin delete driver failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to remove driver.' } });
  }
});

// ---------- Support, Complaints, Refunds & Queries ----------
adminRouter.get('/support', async (req, res) => {
  try {
    const type = typeof req.query['type'] === 'string' ? req.query['type'].toUpperCase() : 'ALL';
    const status = typeof req.query['status'] === 'string' ? req.query['status'].toUpperCase() : 'ALL';
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

    const conditions = [];
    if (type && type !== 'ALL') conditions.push(eq(supportTickets.type, type));
    if (status && status !== 'ALL') conditions.push(eq(supportTickets.status, status));
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(supportTickets.ticketNumber, pattern),
          ilike(supportTickets.customerName, pattern),
          ilike(supportTickets.customerEmail, pattern),
          ilike(supportTickets.orderNumber, pattern),
          ilike(supportTickets.topic, pattern),
        ),
      );
    }

    const tickets = await db
      .select()
      .from(supportTickets)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(supportTickets.createdAt))
      .limit(200);

    const [statusRows, typeRows, [{ refundedPaise }]] = await Promise.all([
      db.select({ status: supportTickets.status, count: sql<number>`count(*)::int` }).from(supportTickets).groupBy(supportTickets.status),
      db.select({ type: supportTickets.type, count: sql<number>`count(*)::int` }).from(supportTickets).groupBy(supportTickets.type),
      db
        .select({ refundedPaise: sql<number>`coalesce(sum(${supportTickets.refundAmountPaise}), 0)::int` })
        .from(supportTickets)
        .where(eq(supportTickets.status, 'REFUNDED')),
    ]);

    const sMap: Record<string, number> = {};
    for (const r of statusRows) sMap[r.status] = r.count;
    const tMap: Record<string, number> = {};
    for (const r of typeRows) tMap[r.type] = r.count;

    res.json({
      data: {
        tickets,
        counts: {
          open: (sMap['OPEN'] ?? 0) + (sMap['IN_PROGRESS'] ?? 0),
          resolved: (sMap['RESOLVED'] ?? 0) + (sMap['REFUNDED'] ?? 0) + (sMap['CLOSED'] ?? 0),
          refunds: tMap['REFUND'] ?? 0,
          complaints: tMap['COMPLAINT'] ?? 0,
          queries: tMap['QUERY'] ?? 0,
          support: tMap['SUPPORT'] ?? 0,
          refundedPaise,
        },
      },
    });
  } catch (err) {
    logger.error('Admin support list failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load support tickets.' } });
  }
});

adminRouter.patch('/support/:id', async (req: AuthRequest, res) => {
  const parsed = parseBody(supportUpdateSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const id = String(req.params['id']);
    const [before] = await db.select().from(supportTickets).where(eq(supportTickets.id, id)).limit(1);
    if (!before) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ticket not found.' } });
      return;
    }

    const nextStatus = parsed.data.status ?? before.status;
    const markResolved =
      ['RESOLVED', 'REFUNDED', 'CLOSED'].includes(nextStatus) && !before.resolvedAt;

    const [updated] = await db
      .update(supportTickets)
      .set({
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.refundAmountRupees !== undefined
          ? {
              refundAmountPaise:
                parsed.data.refundAmountRupees === null
                  ? null
                  : rupeesToPaise(parsed.data.refundAmountRupees),
            }
          : {}),
        ...(parsed.data.adminNote !== undefined ? { adminNote: parsed.data.adminNote } : {}),
        ...(markResolved ? { resolvedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, id))
      .returning();

    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: updated.status === 'REFUNDED' ? 'REFUND_APPROVED' : 'SUPPORT_TICKET_UPDATED',
      entityType: 'support_ticket',
      entityId: id,
      beforeJson: { status: before.status, priority: before.priority },
      afterJson: {
        ticketNumber: updated.ticketNumber,
        status: updated.status,
        priority: updated.priority,
        refundAmountPaise: updated.refundAmountPaise,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    logger.error('Admin update support ticket failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update ticket.' } });
  }
});

adminRouter.delete('/support/:id', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params['id']);
    const [deleted] = await db.delete(supportTickets).where(eq(supportTickets.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ticket not found.' } });
      return;
    }
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'SUPPORT_TICKET_DELETED',
      entityType: 'support_ticket',
      entityId: id,
      beforeJson: { ticketNumber: deleted.ticketNumber },
    });
    res.json({ data: { id: deleted.id } });
  } catch (err) {
    logger.error('Admin delete support ticket failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to delete ticket.' } });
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

// ---------- WhatsApp via self-hosted Evolution Go ----------
function evolutionFailure(res: import('express').Response, err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : fallback;
  const status = err instanceof EvolutionError && err.httpStatus === 404 ? 404 : 502;
  res.status(status).json({ error: { code: 'EVOLUTION_ERROR', message } });
}

adminRouter.get('/whatsapp/evolution/status', async (_req, res) => {
  try {
    res.json({ data: await getEvolutionStatus() });
  } catch (err) {
    logger.error('Evolution status failed', err);
    evolutionFailure(res, err, 'Unable to read Evolution Go status.');
  }
});

adminRouter.post('/whatsapp/evolution/connect', async (req: AuthRequest, res) => {
  try {
    const result = await connectEvolutionInstance();
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'WHATSAPP_EVOLUTION_CONNECT',
      entityType: 'whatsapp_instance',
      entityId: env.evolutionInstance,
    });
    res.json({ data: result });
  } catch (err) {
    logger.error('Evolution connect failed', err);
    evolutionFailure(res, err, 'Unable to start Evolution Go connection.');
  }
});

adminRouter.get('/whatsapp/evolution/qr', async (_req, res) => {
  try {
    res.json({ data: await getEvolutionQr() });
  } catch (err) {
    evolutionFailure(res, err, 'Unable to fetch QR code.');
  }
});

const evolutionTestSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  text: z.string().trim().min(1).max(1000).optional(),
});

adminRouter.post('/whatsapp/evolution/test', async (req: AuthRequest, res) => {
  const parsed = evolutionTestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid phone number (10+ digits).' } });
    return;
  }
  const number = normalizeIndianPhone(parsed.data.phone);
  if (number.length < 11) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid phone number with country code.' } });
    return;
  }
  const result = await sendEvolutionText(
    number,
    parsed.data.text || 'Test message from the store admin panel. WhatsApp via Evolution Go is working ✅',
  );
  await recordAdminActivity({
    actorUserId: req.user!.id,
    action: 'WHATSAPP_EVOLUTION_TEST',
    entityType: 'whatsapp_instance',
    entityId: env.evolutionInstance,
  }).catch(() => {});
  if (!result.success) {
    res.status(502).json({ error: { code: 'EVOLUTION_ERROR', message: result.errorMessage ?? 'Send failed.' } });
    return;
  }
  res.json({ data: { ok: true, to: number, providerMessageId: result.providerMessageId ?? null } });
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
          storageMode: env.storageMode,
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
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: 'DELIVERY_SLOT_CREATED',
      entityType: 'delivery_slot',
      entityId: created.id,
      afterJson: { label: created.label, startTime: created.startTime, endTime: created.endTime },
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Admin create slot failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to add delivery slot.' } });
  }
});

adminRouter.patch('/delivery-slots/:id/toggle', async (req: AuthRequest, res) => {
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
    await recordAdminActivity({
      actorUserId: req.user!.id,
      action: updated.isActive ? 'DELIVERY_SLOT_ENABLED' : 'DELIVERY_SLOT_DISABLED',
      entityType: 'delivery_slot',
      entityId: id,
      afterJson: { label: updated.label, isActive: updated.isActive },
    });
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
