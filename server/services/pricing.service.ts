import { and, count, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  cartItems,
  carts,
  categories,
  couponRedemptions,
  coupons,
  productImages,
  products,
  productVariants,
  storeSettings,
} from '../../src/db/schema.ts';
import { computeCouponDiscountPaise, computeDiscountPercent, formatINR } from '../../shared/pricing.ts';

export async function getStoreSettingsRow() {
  const [row] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  if (row) return row;
  return {
    id: 1,
    storeName: 'YelloMart',
    supportPhone: '+91 98765 43210',
    supportEmail: 'support@yellomart.local',
    ownerWhatsappPhone: '',
    deliveryFeePaise: 4000,
    freeDeliveryThresholdPaise: 49900,
    codEnabled: true,
    codMaxOrderPaise: 1000000,
    defaultLowStockThreshold: 10,
    updatedAt: new Date(),
  };
}

export async function validateCouponForUser(params: {
  code: string;
  userId: string;
  subtotalSellingPaise: number;
}): Promise<{
  valid: boolean;
  message: string;
  couponId?: string;
  code?: string;
  discountPaise: number;
  title?: string;
}> {
  const normalized = params.code.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, message: 'Please enter a coupon code.', discountPaise: 0 };
  }

  const [coupon] = await db
    .select()
    .from(coupons)
    .where(eq(coupons.code, normalized))
    .limit(1);

  if (!coupon) {
    return { valid: false, message: `Coupon "${normalized}" was not found.`, discountPaise: 0 };
  }

  if (!coupon.isActive) {
    return { valid: false, message: `Coupon "${normalized}" is currently inactive.`, discountPaise: 0 };
  }

  const now = new Date();
  if (coupon.startsAt > now) {
    return { valid: false, message: `Coupon "${normalized}" is not active yet.`, discountPaise: 0 };
  }
  if (coupon.expiresAt && coupon.expiresAt < now) {
    return { valid: false, message: `Coupon "${normalized}" has expired.`, discountPaise: 0 };
  }

  if (params.subtotalSellingPaise < coupon.minOrderPaise) {
    return {
      valid: false,
      message: `Add ${formatINR(coupon.minOrderPaise - params.subtotalSellingPaise)} more to use ${normalized} (min. order ${formatINR(coupon.minOrderPaise)}).`,
      discountPaise: 0,
    };
  }

  if (coupon.usageLimitTotal !== null && coupon.usedCount >= coupon.usageLimitTotal) {
    return { valid: false, message: `Coupon "${normalized}" has reached its usage limit.`, discountPaise: 0 };
  }

  if (coupon.usageLimitPerUser !== null) {
    const [{ cnt }] = await db
      .select({ cnt: count() })
      .from(couponRedemptions)
      .where(
        and(
          eq(couponRedemptions.couponId, coupon.id),
          eq(couponRedemptions.userId, params.userId),
          eq(couponRedemptions.status, 'APPLIED'),
        ),
      );
    if (Number(cnt) >= coupon.usageLimitPerUser) {
      return {
        valid: false,
        message: `You have already used coupon "${normalized}" the maximum number of times.`,
        discountPaise: 0,
      };
    }
  }

  const discountPaise = computeCouponDiscountPaise({
    subtotalPaise: params.subtotalSellingPaise,
    discountType: coupon.discountType as 'PERCENTAGE' | 'FIXED',
    discountValue: coupon.discountValue,
    maxDiscountPaise: coupon.maxDiscountPaise,
  });

  return {
    valid: true,
    message: `Coupon ${coupon.code} applied — you save ${formatINR(discountPaise)}.`,
    couponId: coupon.id,
    code: coupon.code,
    discountPaise,
    title: coupon.title,
  };
}

export async function getOrCreateCart(userId: string) {
  const existing = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing[0]) return existing[0];
  const [created] = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoUpdate({ target: carts.userId, set: { updatedAt: new Date() } })
    .returning();
  return created;
}

export async function computeCartSummary(userId: string, overrideCouponCode?: string | null) {
  const cart = await getOrCreateCart(userId);
  const settings = await getStoreSettingsRow();

  const rows = await db
    .select({
      cartItemId: cartItems.id,
      quantity: cartItems.quantity,
      variantId: productVariants.id,
      sku: productVariants.sku,
      variantLabel: productVariants.label,
      mrpPaise: productVariants.mrpPaise,
      sellingPricePaise: productVariants.sellingPricePaise,
      stockQty: productVariants.stockQty,
      variantActive: productVariants.isActive,
      productId: products.id,
      productName: products.name,
      productSlug: products.slug,
      productActive: products.isActive,
      categoryName: categories.name,
      imageUrl: productImages.url,
    })
    .from(cartItems)
    .innerJoin(productVariants, eq(cartItems.variantId, productVariants.id))
    .innerJoin(products, eq(productVariants.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(
      productImages,
      and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
    )
    .where(eq(cartItems.cartId, cart.id));

  let subtotalMrpPaise = 0;
  let subtotalSellingPaise = 0;
  let hasIssues = false;

  const items = rows.map((r) => {
    const lineMrpPaise = r.mrpPaise * r.quantity;
    const lineTotalPaise = r.sellingPricePaise * r.quantity;
    subtotalMrpPaise += lineMrpPaise;
    subtotalSellingPaise += lineTotalPaise;

    const issue = !r.productActive || !r.variantActive
      ? 'This item is no longer available.'
      : r.stockQty === 0
        ? 'Out of stock.'
        : r.quantity > r.stockQty
          ? `Only ${r.stockQty} left in stock.`
          : null;

    if (issue) hasIssues = true;

    return {
      id: r.cartItemId,
      variantId: r.variantId,
      productId: r.productId,
      productName: r.productName,
      productSlug: r.productSlug,
      categoryName: r.categoryName,
      variantLabel: r.variantLabel,
      sku: r.sku,
      imageUrl: r.imageUrl ?? null,
      quantity: r.quantity,
      mrpPaise: r.mrpPaise,
      unitPricePaise: r.sellingPricePaise,
      discountPercent: computeDiscountPercent(r.mrpPaise, r.sellingPricePaise),
      lineTotalPaise,
      stockQty: r.stockQty,
      issue,
    };
  });

  const productDiscountPaise = Math.max(0, subtotalMrpPaise - subtotalSellingPaise);
  const couponToCheck = overrideCouponCode !== undefined ? overrideCouponCode : cart.couponCode;

  let coupon: {
    code: string;
    title?: string;
    discountPaise: number;
    valid: boolean;
    message: string;
  } | null = null;

  let couponDiscountPaise = 0;
  if (couponToCheck && subtotalSellingPaise > 0) {
    const result = await validateCouponForUser({
      code: couponToCheck,
      userId,
      subtotalSellingPaise,
    });
    coupon = {
      code: result.code ?? couponToCheck.toUpperCase(),
      title: result.title,
      discountPaise: result.discountPaise,
      valid: result.valid,
      message: result.message,
    };
    if (result.valid) couponDiscountPaise = result.discountPaise;
  }

  const afterCouponPaise = Math.max(0, subtotalSellingPaise - couponDiscountPaise);
  const freeDeliveryThresholdPaise = settings.freeDeliveryThresholdPaise;
  const deliveryFeePaise =
    items.length === 0
      ? 0
      : afterCouponPaise >= freeDeliveryThresholdPaise
        ? 0
        : settings.deliveryFeePaise;
  const amountForFreeDeliveryPaise = Math.max(0, freeDeliveryThresholdPaise - afterCouponPaise);
  const grandTotalPaise = afterCouponPaise + deliveryFeePaise;

  return {
    cartId: cart.id,
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotalMrpPaise,
    subtotalSellingPaise,
    productDiscountPaise,
    coupon,
    couponDiscountPaise,
    deliveryFeePaise,
    freeDeliveryThresholdPaise,
    amountForFreeDeliveryPaise,
    grandTotalPaise,
    codEnabled: settings.codEnabled,
    codMaxOrderPaise: settings.codMaxOrderPaise,
    hasIssues,
  };
}
