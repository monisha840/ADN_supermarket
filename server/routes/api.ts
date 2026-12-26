import { Router } from 'express';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  addresses,
  cartItems,
  carts,
  categories,
  coupons,
  deliverySlots,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  productImages,
  productReviews,
  products,
  productVariants,
  promoBanners,
  roles,
  sessions,
  supportTickets,
  userRoles,
  users,
  wishlists,
} from '../../src/db/schema.ts';
import {
  addressSchema,
  applyCouponSchema,
  cartItemSchema,
  checkoutOrderSchema,
  loginSchema,
  profileUpdateSchema,
  razorpayVerifySchema,
  registerSchema,
  reviewInputSchema,
  setupAdminSchema,
} from '../../shared/schemas.ts';
import { computeDiscountPercent } from '../../shared/pricing.ts';
import { ORDER_STATUS, PAYMENT_STATUS, ROLE_CODES } from '../../shared/constants.ts';
import {
  assignRole,
  clearSessionCookie,
  optionalAuth,
  requireAuth,
  setSessionCookie,
  type AuthRequest,
} from '../middleware/auth.ts';
import { env, isRazorpayConfigured } from '../config/env.ts';
import { DEMO_ADMIN_EMAIL, DEMO_ADMIN_NAME, isDemoLoginEnabled, isDemoUser } from '../config/demo.ts';
import { getActiveWhatsAppMode } from '../integrations/whatsapp.ts';
import { verifyRazorpayPaymentSignature } from '../integrations/razorpay.ts';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../utils/crypto.ts';
import {
  computeCartSummary,
  getOrCreateCart,
  getStoreSettingsRow,
  validateCouponForUser,
} from '../services/pricing.service.ts';
import {
  DomainError,
  placeOrderTransactional,
  transitionOrderStatus,
} from '../services/order.service.ts';
import { abandonRazorpayOrder, recordRazorpayCapture } from '../services/payment.service.ts';
import { generateInvoicePdfBuffer } from '../services/report.service.ts';
import { recordAdminActivity } from '../services/audit.service.ts';
import { logger } from '../utils/logger.ts';

export const apiRouter = Router();

// Helper for Zod validation errors
function parseBody<T>(schema: { safeParse: (data: unknown) => { success: boolean; data?: T; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } } }, body: unknown) {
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

// ---------- Health & Public Store Config ----------
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'yellomart-api' });
});

apiRouter.get('/store/config', async (_req, res) => {
  try {
    const settings = await getStoreSettingsRow();
    const slots = await db
      .select()
      .from(deliverySlots)
      .where(eq(deliverySlots.isActive, true))
      .orderBy(asc(deliverySlots.sortOrder));

    res.json({
      data: {
        storeName: settings.storeName,
        supportPhone: settings.supportPhone,
        supportEmail: settings.supportEmail,
        deliveryFeePaise: settings.deliveryFeePaise,
        freeDeliveryThresholdPaise: settings.freeDeliveryThresholdPaise,
        codEnabled: settings.codEnabled,
        codMaxOrderPaise: settings.codMaxOrderPaise,
        razorpayConfigured: isRazorpayConfigured(),
        demoLoginEnabled: isDemoLoginEnabled(),
        androidApkUrl: (process.env['ANDROID_APK_URL'] ?? '').trim() || null,
        razorpayKeyId: isRazorpayConfigured() ? env.razorpayKeyId : null,
        whatsappMode: getActiveWhatsAppMode(),
        deliverySlots: slots,
      },
    });
  } catch (err) {
    logger.error('Failed to load store config', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load store configuration.' } });
  }
});

apiRouter.get('/coupons/active', async (_req, res) => {
  try {
    const now = new Date();
    const rows = await db
      .select({
        code: coupons.code,
        title: coupons.title,
        description: coupons.description,
        discountType: coupons.discountType,
        discountValue: coupons.discountValue,
        maxDiscountPaise: coupons.maxDiscountPaise,
        minOrderPaise: coupons.minOrderPaise,
        expiresAt: coupons.expiresAt,
      })
      .from(coupons)
      .where(
        and(
          eq(coupons.isActive, true),
          sql`(${coupons.startsAt} IS NULL OR ${coupons.startsAt} <= ${now})`,
          sql`(${coupons.expiresAt} IS NULL OR ${coupons.expiresAt} >= ${now})`,
        ),
      )
      .orderBy(asc(coupons.minOrderPaise));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Failed to load active coupons', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load offers.' } });
  }
});

apiRouter.get('/banners', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: promoBanners.id,
        badge: promoBanners.badge,
        title: promoBanners.title,
        subtitle: promoBanners.subtitle,
        ctaLabel: promoBanners.ctaLabel,
        ctaHref: promoBanners.ctaHref,
        couponCode: promoBanners.couponCode,
        theme: promoBanners.theme,
        endsAt: promoBanners.endsAt,
      })
      .from(promoBanners)
      .where(eq(promoBanners.isActive, true))
      .orderBy(asc(promoBanners.sortOrder), desc(promoBanners.createdAt));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Failed to load banners', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load banners.' } });
  }
});

// ---------- Authentication ----------
apiRouter.get('/auth/admin-setup-status', async (_req, res) => {
  try {
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(roles.code, ROLE_CODES.OWNER_ADMIN));

    res.json({
      data: {
        hasAdmin: Number(cnt) > 0,
        envAdminConfigured: Boolean(env.seedAdminEmail),
      },
    });
  } catch (err) {
    logger.error('Failed to check admin setup status', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Database unavailable.' } });
  }
});

apiRouter.post('/auth/register', async (req, res) => {
  const parsed = parseBody(registerSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }

  try {
    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      res.status(409).json({ error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' } });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(users)
      .values({
        email,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        passwordHash,
        authProvider: 'local',
        lastLoginAt: new Date(),
      })
      .returning();

    await assignRole(created.id, ROLE_CODES.CUSTOMER);
    if (env.seedAdminEmail && email === env.seedAdminEmail) {
      await assignRole(created.id, ROLE_CODES.OWNER_ADMIN);
    }

    const assignedRoles = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, created.id));

    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({
      userId: created.id,
      tokenHash: sha256Hex(token),
      expiresAt,
    });

    setSessionCookie(res, token, expiresAt);
    res.status(201).json({
      data: {
        token,
        expiresAt: expiresAt.toISOString(),
        user: {
          id: created.id,
          email: created.email,
          fullName: created.fullName,
          phone: created.phone,
          authProvider: created.authProvider,
          roles: assignedRoles.map((r) => r.code),
        },
      },
    });
  } catch (err) {
    logger.error('Registration failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not create account. Please try again.' } });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  const parsed = parseBody(loginSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }

  try {
    const email = parsed.data.email.trim().toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !user.passwordHash || !user.isActive) {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } });
      return;
    }

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

    const assignedRoles = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, user.id));

    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt,
    });

    const assignedRoleCodes = assignedRoles.map((r) => r.code);
    if (
      assignedRoleCodes.includes(ROLE_CODES.OWNER_ADMIN) ||
      assignedRoleCodes.includes(ROLE_CODES.STAFF_MANAGER)
    ) {
      await recordAdminActivity({
        actorUserId: user.id,
        action: 'ADMIN_LOGIN',
        entityType: 'auth',
        entityId: user.id,
        afterJson: { email: user.email, roles: assignedRoleCodes },
      });
    }

    setSessionCookie(res, token, expiresAt);
    res.json({
      data: {
        token,
        expiresAt: expiresAt.toISOString(),
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          authProvider: user.authProvider,
          roles: assignedRoles.map((r) => r.code),
        },
      },
    });
  } catch (err) {
    logger.error('Login failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Sign-in failed. Please try again.' } });
  }
});

// Public demo: one click signs in as the shared demo admin (STAFF_MANAGER, limited by demoAdminGuard).
// The account has no password, so it cannot be entered any other way. Off unless DEMO_LOGIN_ENABLED=true.
apiRouter.post('/auth/demo-login', async (_req, res) => {
  if (!isDemoLoginEnabled()) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Demo sign-in is not available.' } });
    return;
  }
  try {
    let [user] = await db.select().from(users).where(eq(users.email, DEMO_ADMIN_EMAIL)).limit(1);
    if (!user) {
      [user] = await db
        .insert(users)
        .values({ email: DEMO_ADMIN_EMAIL, fullName: DEMO_ADMIN_NAME, authProvider: 'demo', passwordHash: null })
        .onConflictDoUpdate({ target: users.email, set: { updatedAt: new Date() } })
        .returning();
    }
    if (!user.isActive) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Demo sign-in is disabled.' } });
      return;
    }
    await assignRole(user.id, ROLE_CODES.STAFF_MANAGER);
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

    const token = generateOpaqueToken();
    // Short demo sessions: 12 hours.
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
    await db.insert(sessions).values({ userId: user.id, tokenHash: sha256Hex(token), expiresAt });

    const assignedRoles = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, user.id));

    await recordAdminActivity({
      actorUserId: user.id,
      action: 'ADMIN_LOGIN',
      entityType: 'auth',
      entityId: user.id,
      afterJson: { email: user.email, demo: true },
    });

    setSessionCookie(res, token, expiresAt);
    res.json({
      data: {
        token,
        expiresAt: expiresAt.toISOString(),
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          authProvider: user.authProvider,
          roles: assignedRoles.map((r) => r.code),
        },
      },
    });
  } catch (err) {
    logger.error('Demo login failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Demo sign-in failed. Please try again.' } });
  }
});

// One-time first-run owner claim (locks itself immediately once an OWNER_ADMIN exists)
apiRouter.post('/auth/setup-admin', optionalAuth, async (req: AuthRequest, res) => {
  if (isDemoUser(req.user)) {
    res.status(403).json({ error: { code: "DEMO_RESTRICTED", message: "Demo mode: the demo account cannot claim the owner role." } });
    return;
  }
  const parsed = parseBody(setupAdminSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Check inside transaction whether an OWNER_ADMIN already exists
      const existingAdmins = await tx
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(eq(roles.code, ROLE_CODES.OWNER_ADMIN))
        .limit(1);

      if (existingAdmins.length > 0) {
        throw new DomainError(409, 'ADMIN_ALREADY_CONFIGURED', 'An owner account is already configured.');
      }

      if (req.user) {
        // Promote currently authenticated user (e.g., Google sign-in)
        const [roleRow] = await tx
          .insert(roles)
          .values({ code: ROLE_CODES.OWNER_ADMIN, name: 'Owner Admin', description: 'Full supermarket access' })
          .onConflictDoUpdate({ target: roles.code, set: { name: 'Owner Admin' } })
          .returning();

        await tx.insert(userRoles).values({ userId: req.user.id, roleId: roleRow.id }).onConflictDoNothing();
        return { promotedExisting: true, userId: req.user.id };
      }

      if (!parsed.data.email || !parsed.data.password || !parsed.data.fullName) {
        throw new DomainError(400, 'VALIDATION_ERROR', 'Name, email, and password (8+ chars) are required.');
      }

      const email = parsed.data.email.trim().toLowerCase();
      const passwordHash = await hashPassword(parsed.data.password);

      const [existingUser] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      let userRow = existingUser;
      if (!userRow) {
        const [created] = await tx
          .insert(users)
          .values({ email, fullName: parsed.data.fullName, passwordHash, authProvider: 'local' })
          .returning();
        userRow = created;
      } else {
        const [updated] = await tx
          .update(users)
          .set({ passwordHash, fullName: parsed.data.fullName, updatedAt: new Date() })
          .where(eq(users.id, userRow.id))
          .returning();
        userRow = updated;
      }

      const [custRole] = await tx
        .insert(roles)
        .values({ code: ROLE_CODES.CUSTOMER, name: 'Customer', description: 'Storefront shopper' })
        .onConflictDoUpdate({ target: roles.code, set: { name: 'Customer' } })
        .returning();
      const [adminRole] = await tx
        .insert(roles)
        .values({ code: ROLE_CODES.OWNER_ADMIN, name: 'Owner Admin', description: 'Full supermarket access' })
        .onConflictDoUpdate({ target: roles.code, set: { name: 'Owner Admin' } })
        .returning();

      await tx.insert(userRoles).values({ userId: userRow.id, roleId: custRole.id }).onConflictDoNothing();
      await tx.insert(userRoles).values({ userId: userRow.id, roleId: adminRole.id }).onConflictDoNothing();

      const token = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await tx.insert(sessions).values({ userId: userRow.id, tokenHash: sha256Hex(token), expiresAt });

      return {
        promotedExisting: false,
        token,
        expiresAt,
        user: {
          id: userRow.id,
          email: userRow.email,
          fullName: userRow.fullName,
          phone: userRow.phone,
          authProvider: userRow.authProvider,
          roles: [ROLE_CODES.CUSTOMER, ROLE_CODES.OWNER_ADMIN],
        },
      };
    });

    const claimedUserId = 'userId' in result ? result.userId : result.user?.id;
    if (claimedUserId) {
      await recordAdminActivity({
        actorUserId: claimedUserId,
        action: 'OWNER_ADMIN_CLAIMED',
        entityType: 'user',
        entityId: claimedUserId,
        afterJson: { promotedExisting: result.promotedExisting },
      });
    }

    if ('token' in result && result.token) {
      setSessionCookie(res, result.token, result.expiresAt);
    }
    res.status(201).json({ data: result });
  } catch (err) {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    logger.error('First-run admin setup failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to set up owner account.' } });
  }
});

// Mobile app sign-in handoff: the app opens the website's /login?mobile=1 in a secure browser tab;
// once the shopper is signed in there (email or Google), the page calls this to mint a separate
// session for the app and redirects to yellomart://auth?token=... The token is never stored by the site.
apiRouter.post('/auth/mobile-handoff', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({ userId: req.user!.id, tokenHash: sha256Hex(token), expiresAt });
    res.json({ data: { token, expiresAt: expiresAt.toISOString() } });
  } catch (err) {
    logger.error('Mobile handoff failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Could not hand the session to the app.' } });
  }
});

apiRouter.post('/auth/logout', optionalAuth, async (req: AuthRequest, res) => {
  try {
    if (req.sessionTokenHash) {
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.tokenHash, req.sessionTokenHash));
    }
    clearSessionCookie(res);
    res.json({ data: { ok: true } });
  } catch {
    clearSessionCookie(res);
    res.json({ data: { ok: true } });
  }
});

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ data: req.user });
});

// ---------- Public Catalogue ----------
apiRouter.get('/categories', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        description: categories.description,
        imageUrl: categories.imageUrl,
        sortOrder: categories.sortOrder,
        productCount: sql<number>`(SELECT count(*)::int FROM products p WHERE p.category_id = categories.id AND p.is_active = true)`,
      })
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    res.json({ data: rows });
  } catch (err) {
    logger.error('Failed to load categories', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load categories.' } });
  }
});

apiRouter.get('/products', async (req, res) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const categorySlug = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const featured = req.query['featured'] === 'true';
    const inStockOnly = req.query['inStock'] === 'true';
    const minPriceRupees = Number(req.query['minPrice'] ?? NaN);
    const maxPriceRupees = Number(req.query['maxPrice'] ?? NaN);
    const minDiscount = Number(req.query['minDiscount'] ?? NaN);
    const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'popular';

    const conditions = [eq(products.isActive, true), eq(categories.isActive, true)];
    if (categorySlug && categorySlug !== 'all') {
      conditions.push(eq(categories.slug, categorySlug));
    }
    if (featured) {
      conditions.push(eq(products.isFeatured, true));
    }
    if (q) {
      const pattern = `%${q}%`;
      const searchCond = or(
        ilike(products.name, pattern),
        ilike(products.shortDescription, pattern),
        ilike(products.searchKeywords, pattern),
        ilike(categories.name, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    const orderBy =
      sort === 'newest'
        ? desc(products.createdAt)
        : desc(products.soldCount);

    const productRows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        name: products.name,
        slug: products.slug,
        shortDescription: products.shortDescription,
        description: products.description,
        benefits: products.benefits,
        isFeatured: products.isFeatured,
        soldCount: products.soldCount,
        createdAt: products.createdAt,
        imageUrl: productImages.url,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(
        productImages,
        and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
      )
      .where(and(...conditions))
      .orderBy(orderBy, asc(products.name));

    if (productRows.length === 0) {
      res.json({ data: [], meta: { total: 0 } });
      return;
    }

    const productIds = productRows.map((p) => p.id);
    const variantRows = await db
      .select()
      .from(productVariants)
      .where(and(inArray(productVariants.productId, productIds), eq(productVariants.isActive, true)))
      .orderBy(desc(productVariants.isDefault), asc(productVariants.sortOrder));

    const variantsByProduct = new Map<string, Array<Record<string, unknown>>>();
    for (const v of variantRows) {
      const list = variantsByProduct.get(v.productId) ?? [];
      list.push({
        id: v.id,
        sku: v.sku,
        label: v.label,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        discountPercent: computeDiscountPercent(v.mrpPaise, v.sellingPricePaise),
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
        isDefault: v.isDefault,
      });
      variantsByProduct.set(v.productId, list);
    }

    let items = productRows
      .map((p) => {
        const variants = variantsByProduct.get(p.id) ?? [];
        const defaultVariant = variants[0] as
          | { sellingPricePaise: number; mrpPaise: number; discountPercent: number; stockQty: number }
          | undefined;
        const maxDiscount = variants.reduce(
          (m, v) => Math.max(m, Number(v.discountPercent ?? 0)),
          0,
        );
        const totalStock = variants.reduce((s, v) => s + Number(v.stockQty ?? 0), 0);

        return {
          ...p,
          imageUrl: p.imageUrl ?? null,
          variants,
          defaultPricePaise: defaultVariant?.sellingPricePaise ?? 0,
          maxDiscountPercent: maxDiscount,
          totalStock,
        };
      })
      .filter((p) => p.variants.length > 0);

    if (inStockOnly) {
      items = items.filter((p) => p.totalStock > 0);
    }
    if (!Number.isNaN(minPriceRupees) && minPriceRupees > 0) {
      items = items.filter((p) => p.defaultPricePaise >= minPriceRupees * 100);
    }
    if (!Number.isNaN(maxPriceRupees) && maxPriceRupees > 0) {
      items = items.filter((p) => p.defaultPricePaise <= maxPriceRupees * 100);
    }
    if (!Number.isNaN(minDiscount) && minDiscount > 0) {
      items = items.filter((p) => p.maxDiscountPercent >= minDiscount);
    }

    if (sort === 'price_asc') {
      items.sort((a, b) => a.defaultPricePaise - b.defaultPricePaise);
    } else if (sort === 'price_desc') {
      items.sort((a, b) => b.defaultPricePaise - a.defaultPricePaise);
    }

    res.json({ data: items, meta: { total: items.length } });
  } catch (err) {
    logger.error('Failed to list products', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load products.' } });
  }
});

apiRouter.get('/products/:slug', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params['slug']);
    const [prod] = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        name: products.name,
        slug: products.slug,
        shortDescription: products.shortDescription,
        description: products.description,
        benefits: products.benefits,
        isFeatured: products.isFeatured,
        isActive: products.isActive,
        soldCount: products.soldCount,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(eq(products.slug, slug), eq(products.isActive, true)))
      .limit(1);

    if (!prod) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } });
      return;
    }

    const images = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, prod.id))
      .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder));

    const variants = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, prod.id), eq(productVariants.isActive, true)))
      .orderBy(desc(productVariants.isDefault), asc(productVariants.sortOrder));

    const reviews = await db
      .select({
        id: productReviews.id,
        rating: productReviews.rating,
        title: productReviews.title,
        comment: productReviews.comment,
        createdAt: productReviews.createdAt,
        reviewerName: users.fullName,
      })
      .from(productReviews)
      .innerJoin(users, eq(productReviews.userId, users.id))
      .where(and(eq(productReviews.productId, prod.id), eq(productReviews.isPublished, true)))
      .orderBy(desc(productReviews.createdAt));

    let canReview = false;
    if (req.user) {
      const eligible = await db
        .select({ orderItemId: orderItems.id })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .leftJoin(productReviews, eq(productReviews.orderItemId, orderItems.id))
        .where(
          and(
            eq(orderItems.productId, prod.id),
            eq(orders.userId, req.user.id),
            eq(orders.orderStatus, ORDER_STATUS.DELIVERED),
            sql`${productReviews.id} IS NULL`,
          ),
        )
        .limit(1);
      canReview = eligible.length > 0;
    }

    const avgRating =
      reviews.length > 0
        ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
        : null;

    // Related products in same category
    const relatedRows = await db
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        categoryName: categories.name,
        imageUrl: productImages.url,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(
        productImages,
        and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
      )
      .where(
        and(
          eq(products.categoryId, prod.categoryId),
          eq(products.isActive, true),
          sql`${products.id} <> ${prod.id}`,
        ),
      )
      .limit(4);

    const relatedIds = relatedRows.map((r) => r.id);
    const relatedVariants =
      relatedIds.length > 0
        ? await db
            .select()
            .from(productVariants)
            .where(and(inArray(productVariants.productId, relatedIds), eq(productVariants.isActive, true)))
            .orderBy(desc(productVariants.isDefault), asc(productVariants.sortOrder))
        : [];

    const related = relatedRows.map((r) => {
      const vs = relatedVariants
        .filter((v) => v.productId === r.id)
        .map((v) => ({
          id: v.id,
          sku: v.sku,
          label: v.label,
          mrpPaise: v.mrpPaise,
          sellingPricePaise: v.sellingPricePaise,
          discountPercent: computeDiscountPercent(v.mrpPaise, v.sellingPricePaise),
          stockQty: v.stockQty,
          lowStockThreshold: v.lowStockThreshold,
          isDefault: v.isDefault,
        }));
      return {
        ...r,
        categorySlug: prod.categorySlug,
        imageUrl: r.imageUrl ?? null,
        variants: vs,
        defaultPricePaise: vs[0]?.sellingPricePaise ?? 0,
        maxDiscountPercent: vs.reduce((m, v) => Math.max(m, v.discountPercent), 0),
        totalStock: vs.reduce((s, v) => s + v.stockQty, 0),
      };
    });

    res.json({
      data: {
        ...prod,
        images,
        variants: variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          label: v.label,
          mrpPaise: v.mrpPaise,
          sellingPricePaise: v.sellingPricePaise,
          discountPercent: computeDiscountPercent(v.mrpPaise, v.sellingPricePaise),
          stockQty: v.stockQty,
          lowStockThreshold: v.lowStockThreshold,
          isDefault: v.isDefault,
        })),
        reviews,
        avgRating,
        canReview,
        related,
      },
    });
  } catch (err) {
    logger.error('Failed to load product detail', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load product.' } });
  }
});

// Verified-buyer review
apiRouter.post('/products/:id/reviews', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(reviewInputSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const productId = String(req.params['id']);
    const [eligible] = await db
      .select({ orderItemId: orderItems.id })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .leftJoin(productReviews, eq(productReviews.orderItemId, orderItems.id))
      .where(
        and(
          eq(orderItems.productId, productId),
          eq(orders.userId, req.user!.id),
          eq(orders.orderStatus, ORDER_STATUS.DELIVERED),
          sql`${productReviews.id} IS NULL`,
        ),
      )
      .limit(1);

    if (!eligible) {
      res.status(403).json({
        error: {
          code: 'NOT_ELIGIBLE',
          message: 'Only customers who received this product can leave a verified review.',
        },
      });
      return;
    }

    const [created] = await db
      .insert(productReviews)
      .values({
        productId,
        userId: req.user!.id,
        orderItemId: eligible.orderItemId,
        rating: parsed.data.rating,
        title: parsed.data.title || null,
        comment: parsed.data.comment,
      })
      .returning();

    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Failed to save review', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to save review.' } });
  }
});

// ---------- Account: Profile, Addresses, Wishlist ----------
apiRouter.patch('/account/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(profileUpdateSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        authProvider: users.authProvider,
      });

    res.json({ data: { ...updated, roles: req.user!.roles } });
  } catch (err) {
    logger.error('Profile update failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update profile.' } });
  }
});

apiRouter.get('/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.userId, req.user!.id), sql`${addresses.deletedAt} IS NULL`))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
    res.json({ data: rows });
  } catch (err) {
    logger.error('Failed to load addresses', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load addresses.' } });
  }
});

apiRouter.post('/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(addressSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const created = await db.transaction(async (tx) => {
      if (parsed.data.isDefault) {
        await tx
          .update(addresses)
          .set({ isDefault: false })
          .where(eq(addresses.userId, req.user!.id));
      }
      const [row] = await tx
        .insert(addresses)
        .values({
          userId: req.user!.id,
          label: parsed.data.label,
          recipientName: parsed.data.recipientName,
          phone: parsed.data.phone,
          line1: parsed.data.line1,
          line2: parsed.data.line2 || null,
          landmark: parsed.data.landmark || null,
          city: parsed.data.city,
          state: parsed.data.state,
          postalCode: parsed.data.postalCode,
          isDefault: Boolean(parsed.data.isDefault),
        })
        .returning();
      return row;
    });
    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Failed to create address', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to save address.' } });
  }
});

apiRouter.patch('/account/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(addressSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }
  try {
    const addressId = String(req.params['id']);
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(addresses)
        .where(and(eq(addresses.id, addressId), eq(addresses.userId, req.user!.id)))
        .limit(1);
      if (!existing || existing.deletedAt) return null;

      if (parsed.data.isDefault) {
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, req.user!.id));
      }
      const [row] = await tx
        .update(addresses)
        .set({
          label: parsed.data.label,
          recipientName: parsed.data.recipientName,
          phone: parsed.data.phone,
          line1: parsed.data.line1,
          line2: parsed.data.line2 || null,
          landmark: parsed.data.landmark || null,
          city: parsed.data.city,
          state: parsed.data.state,
          postalCode: parsed.data.postalCode,
          isDefault: Boolean(parsed.data.isDefault),
          updatedAt: new Date(),
        })
        .where(eq(addresses.id, addressId))
        .returning();
      return row;
    });
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Address not found.' } });
      return;
    }
    res.json({ data: updated });
  } catch (err) {
    logger.error('Failed to update address', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update address.' } });
  }
});

apiRouter.delete('/account/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const addressId = String(req.params['id']);
    const [updated] = await db
      .update(addresses)
      .set({ deletedAt: new Date(), isDefault: false })
      .where(and(eq(addresses.id, addressId), eq(addresses.userId, req.user!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Address not found.' } });
      return;
    }
    res.json({ data: { ok: true } });
  } catch (err) {
    logger.error('Failed to delete address', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to delete address.' } });
  }
});

apiRouter.get('/account/wishlist', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        productId: products.id,
        name: products.name,
        slug: products.slug,
        categoryName: categories.name,
        categorySlug: categories.slug,
        imageUrl: productImages.url,
        createdAt: wishlists.createdAt,
      })
      .from(wishlists)
      .innerJoin(products, eq(wishlists.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(productImages, and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)))
      .where(eq(wishlists.userId, req.user!.id))
      .orderBy(desc(wishlists.createdAt));

    const ids = rows.map((r) => r.productId);
    const vars = ids.length
      ? await db
          .select()
          .from(productVariants)
          .where(and(inArray(productVariants.productId, ids), eq(productVariants.isActive, true)))
          .orderBy(desc(productVariants.isDefault), asc(productVariants.sortOrder))
      : [];

    const data = rows.map((r) => {
      const pVars = vars
        .filter((v) => v.productId === r.productId)
        .map((v) => ({
          id: v.id,
          sku: v.sku,
          label: v.label,
          mrpPaise: v.mrpPaise,
          sellingPricePaise: v.sellingPricePaise,
          discountPercent: computeDiscountPercent(v.mrpPaise, v.sellingPricePaise),
          stockQty: v.stockQty,
          lowStockThreshold: v.lowStockThreshold,
          isDefault: v.isDefault,
        }));
      return {
        id: r.productId,
        name: r.name,
        slug: r.slug,
        categoryName: r.categoryName,
        categorySlug: r.categorySlug,
        imageUrl: r.imageUrl ?? null,
        variants: pVars,
        defaultPricePaise: pVars[0]?.sellingPricePaise ?? 0,
        maxDiscountPercent: pVars.reduce((m, v) => Math.max(m, v.discountPercent), 0),
        totalStock: pVars.reduce((s, v) => s + v.stockQty, 0),
      };
    });

    res.json({ data });
  } catch (err) {
    logger.error('Failed to load wishlist', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load wishlist.' } });
  }
});

apiRouter.post('/account/wishlist/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const productId = String(req.params['productId']);
    await db
      .insert(wishlists)
      .values({ userId: req.user!.id, productId })
      .onConflictDoNothing();
    res.status(201).json({ data: { ok: true } });
  } catch (err) {
    logger.error('Failed to add to wishlist', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update wishlist.' } });
  }
});

apiRouter.delete('/account/wishlist/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const productId = String(req.params['productId']);
    await db
      .delete(wishlists)
      .where(and(eq(wishlists.userId, req.user!.id), eq(wishlists.productId, productId)));
    res.json({ data: { ok: true } });
  } catch (err) {
    logger.error('Failed to remove from wishlist', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update wishlist.' } });
  }
});

// ---------- Cart (Server-Authoritative Pricing) ----------
apiRouter.get('/cart', requireAuth, async (req: AuthRequest, res) => {
  try {
    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: summary });
  } catch (err) {
    logger.error('Failed to load cart', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load cart.' } });
  }
});

apiRouter.post('/cart/items', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(cartItemSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const [variant] = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.id, parsed.data.variantId), eq(productVariants.isActive, true)))
      .limit(1);

    if (!variant) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Selected variant is unavailable.' } });
      return;
    }

    const cart = await getOrCreateCart(req.user!.id);
    const [existing] = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variant.id)))
      .limit(1);

    const nextQty = (existing?.quantity ?? 0) + parsed.data.quantity;
    if (nextQty > variant.stockQty) {
      res.status(409).json({
        error: {
          code: 'INSUFFICIENT_STOCK',
          message: variant.stockQty === 0 ? 'This item is out of stock.' : `Only ${variant.stockQty} available in stock.`,
        },
      });
      return;
    }

    if (existing) {
      await db
        .update(cartItems)
        .set({ quantity: nextQty, updatedAt: new Date() })
        .where(eq(cartItems.id, existing.id));
    } else {
      await db.insert(cartItems).values({
        cartId: cart.id,
        variantId: variant.id,
        quantity: nextQty,
      });
    }

    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: summary });
  } catch (err) {
    logger.error('Failed to add cart item', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to add item to cart.' } });
  }
});

apiRouter.patch('/cart/items/:variantId', requireAuth, async (req: AuthRequest, res) => {
  const qty = Number(req.body?.quantity);
  if (!Number.isInteger(qty) || qty < 0 || qty > 99) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Quantity must be between 0 and 99.' } });
    return;
  }
  try {
    const variantId = String(req.params['variantId']);
    const cart = await getOrCreateCart(req.user!.id);

    if (qty === 0) {
      await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)));
    } else {
      const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, variantId)).limit(1);
      if (!variant || !variant.isActive) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Variant not available.' } });
        return;
      }
      if (qty > variant.stockQty) {
        res.status(409).json({
          error: { code: 'INSUFFICIENT_STOCK', message: `Only ${variant.stockQty} available in stock.` },
        });
        return;
      }
      await db
        .update(cartItems)
        .set({ quantity: qty, updatedAt: new Date() })
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)));
    }

    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: summary });
  } catch (err) {
    logger.error('Failed to update cart item', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update cart.' } });
  }
});

apiRouter.delete('/cart/items/:variantId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const variantId = String(req.params['variantId']);
    const cart = await getOrCreateCart(req.user!.id);
    await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)));
    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: summary });
  } catch (err) {
    logger.error('Failed to remove cart item', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to update cart.' } });
  }
});

apiRouter.post('/cart/coupon', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(applyCouponSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }
  try {
    const current = await computeCartSummary(req.user!.id, null);
    if (current.items.length === 0) {
      res.status(400).json({ error: { code: 'EMPTY_CART', message: 'Add items to your cart before applying a coupon.' } });
      return;
    }
    const check = await validateCouponForUser({
      code: parsed.data.code,
      userId: req.user!.id,
      subtotalSellingPaise: current.subtotalSellingPaise,
    });
    if (!check.valid) {
      res.status(400).json({ error: { code: 'INVALID_COUPON', message: check.message } });
      return;
    }
    const cart = await getOrCreateCart(req.user!.id);
    await db
      .update(carts)
      .set({ couponCode: check.code, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));

    const updated = await computeCartSummary(req.user!.id);
    res.json({ data: updated });
  } catch (err) {
    logger.error('Failed to apply coupon', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to apply coupon.' } });
  }
});

apiRouter.delete('/cart/coupon', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cart = await getOrCreateCart(req.user!.id);
    await db.update(carts).set({ couponCode: null, updatedAt: new Date() }).where(eq(carts.id, cart.id));
    const updated = await computeCartSummary(req.user!.id);
    res.json({ data: updated });
  } catch (err) {
    logger.error('Failed to remove coupon', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to remove coupon.' } });
  }
});

apiRouter.post('/cart/merge', requireAuth, async (req: AuthRequest, res) => {
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  try {
    const cart = await getOrCreateCart(req.user!.id);
    for (const raw of rawItems.slice(0, 40)) {
      const variantId = typeof raw?.variantId === 'string' ? raw.variantId : '';
      const qty = Number(raw?.quantity ?? 0);
      if (!variantId || !Number.isInteger(qty) || qty <= 0) continue;

      const [variant] = await db
        .select()
        .from(productVariants)
        .where(and(eq(productVariants.id, variantId), eq(productVariants.isActive, true)))
        .limit(1);
      if (!variant || variant.stockQty <= 0) continue;

      const [existing] = await db
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)))
        .limit(1);

      const mergedQty = Math.min(variant.stockQty, Math.min(99, (existing?.quantity ?? 0) + qty));
      if (existing) {
        await db
          .update(cartItems)
          .set({ quantity: mergedQty, updatedAt: new Date() })
          .where(eq(cartItems.id, existing.id));
      } else {
        await db.insert(cartItems).values({
          cartId: cart.id,
          variantId,
          quantity: mergedQty,
        });
      }
    }
    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: summary });
  } catch (err) {
    logger.error('Failed to merge guest cart', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to sync guest cart.' } });
  }
});

// ---------- Checkout & Orders ----------
apiRouter.post('/orders', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(checkoutOrderSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message, fieldErrors: parsed.fieldErrors } });
    return;
  }

  const idempotencyKey =
    String(req.headers['idempotency-key'] ?? '').trim() ||
    `${req.user!.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  try {
    const result = await placeOrderTransactional({
      userId: req.user!.id,
      idempotencyKey,
      addressId: parsed.data.addressId,
      paymentMethod: parsed.data.paymentMethod,
      deliverySlotId: parsed.data.deliverySlotId ?? null,
      deliveryDate: parsed.data.deliveryDate ?? null,
      couponCode: parsed.data.couponCode ?? null,
      customerNote: parsed.data.customerNote,
    });

    res.status(result.deduplicated ? 200 : 201).json({
      data: {
        order: result.order,
        payment: result.payment,
        razorpayKeyId: isRazorpayConfigured() ? env.razorpayKeyId : null,
      },
    });
  } catch (err) {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    logger.error('Order placement failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to place order right now.' } });
  }
});

apiRouter.post('/payments/razorpay/verify', requireAuth, async (req: AuthRequest, res) => {
  const parsed = parseBody(razorpayVerifySchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.message } });
    return;
  }

  try {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, parsed.data.orderId), eq(orders.userId, req.user!.id)))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }

    const [payment] = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.providerOrderId, parsed.data.razorpayOrderId),
        ),
      )
      .limit(1);

    if (!payment) {
      res.status(400).json({ error: { code: 'PAYMENT_MISMATCH', message: 'Payment reference does not match this order.' } });
      return;
    }

    const valid = verifyRazorpayPaymentSignature({
      razorpayOrderId: parsed.data.razorpayOrderId,
      razorpayPaymentId: parsed.data.razorpayPaymentId,
      razorpaySignature: parsed.data.razorpaySignature,
    });

    if (!valid) {
      logger.warn('Razorpay signature check failed', { orderId: order.id });
      res.status(400).json({ error: { code: 'INVALID_SIGNATURE', message: 'Payment verification failed.' } });
      return;
    }

    // Amount is never taken from the browser: the gateway order was created server-side for order.grandTotalPaise.
    const result = await recordRazorpayCapture({
      providerOrderId: parsed.data.razorpayOrderId,
      providerPaymentId: parsed.data.razorpayPaymentId,
      signature: parsed.data.razorpaySignature,
      via: 'SIGNATURE',
      actorUserId: req.user!.id,
    });
    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);

    if (result.outcome === 'PAID_AFTER_CANCEL') {
      res.status(409).json({
        error: {
          code: 'ORDER_ALREADY_CANCELLED',
          message: 'Payment received, but this order was already cancelled. The store will refund you.',
        },
      });
      return;
    }

    res.json({ data: { verified: true, order: updatedOrder } });
  } catch (err) {
    logger.error('Razorpay verification failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to verify payment.' } });
  }
});

// Shopper closed the Razorpay popup without paying: cancel the unpaid order and restock.
apiRouter.post('/payments/razorpay/abandon', requireAuth, async (req: AuthRequest, res) => {
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'orderId is required.' } });
    return;
  }
  try {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, req.user!.id)))
      .limit(1);
    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }
    const updated = await abandonRazorpayOrder({
      orderId: order.id,
      actorUserId: req.user!.id,
      reason: 'Online payment was not completed (checkout closed)',
    });
    res.json({ data: { order: updated, cancelled: updated.orderStatus === ORDER_STATUS.CANCELLED } });
  } catch (err) {
    logger.error('Razorpay abandon failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to cancel the unpaid order.' } });
  }
});

apiRouter.get('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.user!.id))
      .orderBy(desc(orders.createdAt));

    const ids = rows.map((o) => o.id);
    const items = ids.length
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ids))
      : [];

    const data = rows.map((o) => ({
      ...o,
      items: items.filter((i) => i.orderId === o.id),
    }));

    res.json({ data });
  } catch (err) {
    logger.error('Failed to list orders', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load orders.' } });
  }
});

apiRouter.get('/orders/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.params['id']);
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, req.user!.id)))
      .limit(1);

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
    logger.error('Failed to load order detail', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load order.' } });
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const updated = await transitionOrderStatus({
      orderId: String(req.params['id']),
      newStatus: ORDER_STATUS.CANCELLED,
      actorUserId: req.user!.id,
      note: typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : 'Cancelled by customer',
      isCustomer: true,
    });
    res.json({ data: updated });
  } catch (err) {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    logger.error('Order cancel failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to cancel order.' } });
  }
});

apiRouter.post('/orders/:id/buy-again', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.params['id']);
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, req.user!.id)))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const cart = await getOrCreateCart(req.user!.id);
    let added = 0;
    const skipped: string[] = [];

    for (const item of items) {
      const [variant] = await db
        .select()
        .from(productVariants)
        .where(and(eq(productVariants.id, item.variantId), eq(productVariants.isActive, true)))
        .limit(1);

      if (!variant || variant.stockQty < 1) {
        skipped.push(`${item.productNameSnapshot} (${item.variantLabelSnapshot})`);
        continue;
      }

      const [existing] = await db
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variant.id)))
        .limit(1);

      const targetQty = Math.min(variant.stockQty, (existing?.quantity ?? 0) + item.quantity);
      if (existing) {
        await db.update(cartItems).set({ quantity: targetQty, updatedAt: new Date() }).where(eq(cartItems.id, existing.id));
      } else {
        await db.insert(cartItems).values({ cartId: cart.id, variantId: variant.id, quantity: targetQty });
      }
      added++;
    }

    const summary = await computeCartSummary(req.user!.id);
    res.json({ data: { cart: summary, added, skipped } });
  } catch (err) {
    logger.error('Buy again failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to re-add items.' } });
  }
});

apiRouter.get('/orders/:id/invoice', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.params['id']);
    const isAdmin = req.user!.roles.includes(ROLE_CODES.OWNER_ADMIN);
    const [order] = await db
      .select()
      .from(orders)
      .where(isAdmin ? eq(orders.id, orderId) : and(eq(orders.id, orderId), eq(orders.userId, req.user!.id)))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
      return;
    }

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const pdf = await generateInvoicePdfBuffer({ ...order, items });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${order.orderNumber}.pdf"`);
    res.send(pdf);
  } catch (err) {
    logger.error('Invoice generation failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to generate invoice.' } });
  }
});

// ---------- Storefront Support, Complaints, Refunds & Queries ----------
apiRouter.post('/support/tickets', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const rawTopic = String(body['topic'] ?? 'general').trim().toLowerCase();
    const description = String(body['description'] ?? '').trim();
    const customerEmail = String(body['email'] ?? req.user?.email ?? '').trim().toLowerCase();
    const customerName = String(body['name'] ?? req.user?.fullName ?? (customerEmail.split('@')[0] || 'Customer')).trim().slice(0, 120);
    const customerPhone = body['phone'] ? String(body['phone']).trim().slice(0, 32) : (req.user?.phone ?? null);
    const orderNumber = body['orderNumber'] ? String(body['orderNumber']).trim().toUpperCase().slice(0, 40) : null;
    const resolution = body['resolution'] ? String(body['resolution']).trim().slice(0, 120) : null;

    if (!customerEmail || !customerEmail.includes('@')) {
      res.status(400).json({ error: { code: 'INVALID_EMAIL', message: 'Please provide a valid email address.' } });
      return;
    }
    if (description.length < 10) {
      res.status(400).json({ error: { code: 'INVALID_DESC', message: 'Please describe your issue in at least 10 characters.' } });
      return;
    }

    let type: 'REFUND' | 'COMPLAINT' | 'QUERY' | 'SUPPORT' = 'SUPPORT';
    let topicLabel = 'General Store Help';
    let priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' = 'NORMAL';
    if (rawTopic.includes('refund') || rawTopic.includes('replace')) {
      type = 'REFUND';
      topicLabel = 'Request Refund / Replacement';
      priority = 'HIGH';
    } else if (rawTopic.includes('late') || rawTopic.includes('missing') || rawTopic.includes('delay') || rawTopic.includes('complaint')) {
      type = 'COMPLAINT';
      topicLabel = 'Order Missing or Delayed';
      priority = 'HIGH';
    } else if (rawTopic.includes('payment') || rawTopic.includes('coupon') || rawTopic.includes('query')) {
      type = 'QUERY';
      topicLabel = 'Payment & Coupon Query';
      priority = 'NORMAL';
    }

    let matchedOrderId: string | null = null;
    if (orderNumber) {
      const [ord] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);
      if (ord) matchedOrderId = ord.id;
    }

    const ticketNumber = `YM-SUP-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString().slice(-3)}`;
    const [created] = await db
      .insert(supportTickets)
      .values({
        ticketNumber,
        userId: req.user?.id ?? null,
        orderId: matchedOrderId,
        orderNumber: orderNumber || null,
        customerName,
        customerEmail,
        customerPhone,
        type,
        topic: topicLabel,
        resolution,
        description: description.slice(0, 1500),
        priority,
        status: 'OPEN',
      })
      .returning();

    res.status(201).json({ data: created });
  } catch (err) {
    logger.error('Create support ticket failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to submit support query right now.' } });
  }
});

apiRouter.get('/support/my-tickets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(
        or(
          eq(supportTickets.userId, req.user!.id),
          eq(supportTickets.customerEmail, req.user!.email.toLowerCase()),
        ),
      )
      .orderBy(desc(supportTickets.createdAt))
      .limit(20);
    res.json({ data: rows });
  } catch (err) {
    logger.error('Load user tickets failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load your support tickets.' } });
  }
});
