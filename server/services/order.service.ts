import crypto from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  addresses,
  cartItems,
  carts,
  categories,
  couponRedemptions,
  coupons,
  deliverySlots,
  inventoryMovements,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  productImages,
  products,
  productVariants,
  users,
} from '../../src/db/schema.ts';
import {
  canCustomerCancel,
  canTransitionOrder,
  MOVEMENT_TYPES,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  type OrderStatus,
} from '../../shared/constants.ts';
import { computeCouponDiscountPaise } from '../../shared/pricing.ts';
import { createRazorpayOrder } from '../integrations/razorpay.ts';
import { isRazorpayConfigured } from '../config/env.ts';
import { getStoreSettingsRow } from './pricing.service.ts';
import { enqueueOrderNotifications } from './notification.service.ts';

function generateOrderNumber(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = crypto.randomInt(1000, 9999);
  return `YM-${ymd}-${rand}`;
}

export class DomainError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function placeOrderTransactional(params: {
  userId: string;
  idempotencyKey: string;
  addressId: string;
  paymentMethod: 'COD' | 'RAZORPAY';
  deliverySlotId?: string | null;
  deliveryDate?: string | null;
  couponCode?: string | null;
  customerNote?: string;
}) {
  // Check idempotency first
  const existingOrder = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.userId, params.userId),
        eq(orders.idempotencyKey, params.idempotencyKey),
      ),
    )
    .limit(1);

  if (existingOrder[0]) {
    // Replayed request (same Idempotency-Key). Only hand back the gateway order while it is still payable.
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, existingOrder[0].id))
      .limit(1);
    return { order: existingOrder[0], payment: payment ?? null, deduplicated: true };
  }

  if (params.paymentMethod === PAYMENT_METHOD.RAZORPAY && !isRazorpayConfigured()) {
    throw new DomainError(
      503,
      'RAZORPAY_NOT_CONFIGURED',
      'Online payment (Razorpay) is not configured yet. Please select Cash on Delivery or configure Razorpay test keys.',
    );
  }

  const settings = await getStoreSettingsRow();
  if (params.paymentMethod === PAYMENT_METHOD.COD && !settings.codEnabled) {
    throw new DomainError(400, 'COD_DISABLED', 'Cash on Delivery is currently unavailable.');
  }

  const createdResult = await db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!user) throw new DomainError(401, 'USER_NOT_FOUND', 'Account not found.');

    const [addr] = await tx
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, params.addressId), eq(addresses.userId, params.userId)))
      .limit(1);
    if (!addr || addr.deletedAt) {
      throw new DomainError(404, 'ADDRESS_NOT_FOUND', 'Selected delivery address was not found.');
    }

    let slotSnapshot: { id?: string; label: string; date?: string | null } | null = null;
    if (params.deliverySlotId) {
      const [slot] = await tx
        .select()
        .from(deliverySlots)
        .where(and(eq(deliverySlots.id, params.deliverySlotId), eq(deliverySlots.isActive, true)))
        .limit(1);
      if (slot) {
        slotSnapshot = { id: slot.id, label: slot.label, date: params.deliveryDate ?? null };
      }
    }

    const [cart] = await tx.select().from(carts).where(eq(carts.userId, params.userId)).limit(1);
    if (!cart) {
      throw new DomainError(400, 'EMPTY_CART', 'Your shopping cart is empty.');
    }

    const cItems = await tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .orderBy(asc(cartItems.variantId));

    if (cItems.length === 0) {
      throw new DomainError(400, 'EMPTY_CART', 'Your shopping cart is empty.');
    }

    const variantIds = cItems.map((i) => i.variantId);
    // Lock variant rows in deterministic ascending ID order to prevent deadlocks & overselling
    const lockedVariants = await tx
      .select()
      .from(productVariants)
      .where(inArray(productVariants.id, variantIds))
      .orderBy(asc(productVariants.id))
      .for('update');

    const variantMap = new Map(lockedVariants.map((v) => [v.id, v]));

    const productIds = Array.from(new Set(lockedVariants.map((v) => v.productId)));
    const prodRows = await tx
      .select({
        id: products.id,
        name: products.name,
        isActive: products.isActive,
        categoryName: categories.name,
        imageUrl: productImages.url,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(
        productImages,
        and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
      )
      .where(inArray(products.id, productIds));

    const prodMap = new Map(prodRows.map((p) => [p.id, p]));

    let subtotalMrpPaise = 0;
    let subtotalSellingPaise = 0;

    const preparedItems: Array<{
      productId: string;
      variantId: string;
      categoryNameSnapshot: string;
      productNameSnapshot: string;
      variantLabelSnapshot: string;
      skuSnapshot: string;
      imageUrlSnapshot: string | null;
      mrpPaiseSnapshot: number;
      unitPricePaiseSnapshot: number;
      quantity: number;
      lineTotalPaise: number;
      newStock: number;
    }> = [];

    for (const item of cItems) {
      const variant = variantMap.get(item.variantId);
      if (!variant || !variant.isActive) {
        throw new DomainError(400, 'VARIANT_UNAVAILABLE', 'One of the selected items is no longer available.');
      }
      const prod = prodMap.get(variant.productId);
      if (!prod || !prod.isActive) {
        throw new DomainError(400, 'PRODUCT_UNAVAILABLE', 'One of the selected products is inactive.');
      }
      if (variant.stockQty < item.quantity) {
        throw new DomainError(
          409,
          'INSUFFICIENT_STOCK',
          `Only ${variant.stockQty} left for ${prod.name} (${variant.label}). Please update your cart.`,
        );
      }

      subtotalMrpPaise += variant.mrpPaise * item.quantity;
      subtotalSellingPaise += variant.sellingPricePaise * item.quantity;

      preparedItems.push({
        productId: prod.id,
        variantId: variant.id,
        categoryNameSnapshot: prod.categoryName,
        productNameSnapshot: prod.name,
        variantLabelSnapshot: variant.label,
        skuSnapshot: variant.sku,
        imageUrlSnapshot: prod.imageUrl ?? null,
        mrpPaiseSnapshot: variant.mrpPaise,
        unitPricePaiseSnapshot: variant.sellingPricePaise,
        quantity: item.quantity,
        lineTotalPaise: variant.sellingPricePaise * item.quantity,
        newStock: variant.stockQty - item.quantity,
      });
    }

    const productDiscountPaise = Math.max(0, subtotalMrpPaise - subtotalSellingPaise);

    // Server-side locked coupon validation
    let appliedCoupon: typeof coupons.$inferSelect | null = null;
    let couponDiscountPaise = 0;
    const rawCoupon = (params.couponCode ?? cart.couponCode ?? '').trim().toUpperCase();

    if (rawCoupon) {
      const [lockedCoupon] = await tx
        .select()
        .from(coupons)
        .where(eq(coupons.code, rawCoupon))
        .for('update');

      if (!lockedCoupon || !lockedCoupon.isActive) {
        throw new DomainError(400, 'INVALID_COUPON', `Coupon "${rawCoupon}" is invalid or inactive.`);
      }
      const now = new Date();
      if (lockedCoupon.startsAt > now || (lockedCoupon.expiresAt && lockedCoupon.expiresAt < now)) {
        throw new DomainError(400, 'COUPON_EXPIRED', `Coupon "${rawCoupon}" is not valid today.`);
      }
      if (subtotalSellingPaise < lockedCoupon.minOrderPaise) {
        throw new DomainError(400, 'COUPON_MIN_NOT_MET', `Minimum order not met for coupon "${rawCoupon}".`);
      }
      if (lockedCoupon.usageLimitTotal !== null && lockedCoupon.usedCount >= lockedCoupon.usageLimitTotal) {
        throw new DomainError(400, 'COUPON_LIMIT_REACHED', `Coupon "${rawCoupon}" usage limit has been reached.`);
      }
      if (lockedCoupon.usageLimitPerUser !== null) {
        const [{ cnt }] = await tx
          .select({ cnt: sql<number>`count(*)::int` })
          .from(couponRedemptions)
          .where(
            and(
              eq(couponRedemptions.couponId, lockedCoupon.id),
              eq(couponRedemptions.userId, params.userId),
              eq(couponRedemptions.status, 'APPLIED'),
            ),
          );
        if (cnt >= lockedCoupon.usageLimitPerUser) {
          throw new DomainError(400, 'COUPON_USER_LIMIT', `You have already reached the usage limit for "${rawCoupon}".`);
        }
      }

      couponDiscountPaise = computeCouponDiscountPaise({
        subtotalPaise: subtotalSellingPaise,
        discountType: lockedCoupon.discountType as 'PERCENTAGE' | 'FIXED',
        discountValue: lockedCoupon.discountValue,
        maxDiscountPaise: lockedCoupon.maxDiscountPaise,
      });
      appliedCoupon = lockedCoupon;
    }

    const afterCoupon = Math.max(0, subtotalSellingPaise - couponDiscountPaise);
    const deliveryFeePaise = afterCoupon >= settings.freeDeliveryThresholdPaise ? 0 : settings.deliveryFeePaise;
    const grandTotalPaise = afterCoupon + deliveryFeePaise;

    if (
      params.paymentMethod === PAYMENT_METHOD.COD &&
      settings.codMaxOrderPaise !== null &&
      grandTotalPaise > settings.codMaxOrderPaise
    ) {
      throw new DomainError(
        400,
        'COD_LIMIT_EXCEEDED',
        'Order exceeds maximum Cash on Delivery limit. Please pay online via Razorpay.',
      );
    }

    const isCod = params.paymentMethod === PAYMENT_METHOD.COD;
    const initialStatus: OrderStatus = isCod ? ORDER_STATUS.PLACED : ORDER_STATUS.PENDING_PAYMENT;
    const initialPaymentStatus = isCod ? PAYMENT_STATUS.COD_PENDING : PAYMENT_STATUS.PENDING;

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        orderNumber: generateOrderNumber(),
        userId: params.userId,
        idempotencyKey: params.idempotencyKey,
        orderStatus: initialStatus,
        paymentMethod: params.paymentMethod,
        paymentStatus: initialPaymentStatus,
        subtotalMrpPaise,
        subtotalSellingPaise,
        productDiscountPaise,
        couponCodeSnapshot: appliedCoupon?.code ?? null,
        couponDiscountPaise,
        deliveryFeePaise,
        grandTotalPaise,
        shippingAddressSnapshot: {
          label: addr.label,
          recipientName: addr.recipientName,
          phone: addr.phone,
          line1: addr.line1,
          line2: addr.line2,
          landmark: addr.landmark,
          city: addr.city,
          state: addr.state,
          postalCode: addr.postalCode,
        },
        customerSnapshot: {
          name: user.fullName,
          email: user.email,
          phone: addr.phone || user.phone,
        },
        deliverySlotSnapshot: slotSnapshot,
        customerNote: params.customerNote ?? null,
        placedAt: isCod ? new Date() : null,
      })
      .returning();

    // Immutable snapshots + safe stock deduction + movement log + popularity counter
    for (const item of preparedItems) {
      await tx.insert(orderItems).values({
        orderId: createdOrder.id,
        productId: item.productId,
        variantId: item.variantId,
        categoryNameSnapshot: item.categoryNameSnapshot,
        productNameSnapshot: item.productNameSnapshot,
        variantLabelSnapshot: item.variantLabelSnapshot,
        skuSnapshot: item.skuSnapshot,
        imageUrlSnapshot: item.imageUrlSnapshot,
        mrpPaiseSnapshot: item.mrpPaiseSnapshot,
        unitPricePaiseSnapshot: item.unitPricePaiseSnapshot,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
      });

      await tx
        .update(productVariants)
        .set({ stockQty: item.newStock, updatedAt: new Date() })
        .where(eq(productVariants.id, item.variantId));

      await tx.insert(inventoryMovements).values({
        variantId: item.variantId,
        orderId: createdOrder.id,
        actorUserId: params.userId,
        movementType: MOVEMENT_TYPES.ORDER_DEDUCTION,
        qtyDelta: -item.quantity,
        qtyAfter: item.newStock,
        reason: `Order ${createdOrder.orderNumber}`,
      });

      await tx
        .update(products)
        .set({ soldCount: sql`${products.soldCount} + ${item.quantity}` })
        .where(eq(products.id, item.productId));
    }

    if (appliedCoupon) {
      await tx
        .update(coupons)
        .set({ usedCount: sql`${coupons.usedCount} + 1`, updatedAt: new Date() })
        .where(eq(coupons.id, appliedCoupon.id));

      await tx.insert(couponRedemptions).values({
        couponId: appliedCoupon.id,
        userId: params.userId,
        orderId: createdOrder.id,
        discountAppliedPaise: couponDiscountPaise,
        status: 'APPLIED',
      });
    }

    await tx.insert(orderStatusHistory).values({
      orderId: createdOrder.id,
      fromStatus: null,
      toStatus: initialStatus,
      note: isCod ? 'Order placed with Cash on Delivery' : 'Order created, awaiting Razorpay payment',
      changedByUserId: params.userId,
    });

    // Clear cart for COD immediately (for Razorpay, keep cart clear after creation to avoid double order)
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx.update(carts).set({ couponCode: null, updatedAt: new Date() }).where(eq(carts.id, cart.id));

    return { order: createdOrder, customerPhone: addr.phone || user.phone, customerName: user.fullName };
  });

  // Create Razorpay order outside DB transaction (network call)
  let paymentRow = null;
  if (params.paymentMethod === PAYMENT_METHOD.RAZORPAY) {
    try {
      const rzpOrder = await createRazorpayOrder({
        amountPaise: createdResult.order.grandTotalPaise,
        receipt: createdResult.order.orderNumber,
        notes: { orderId: createdResult.order.id },
      });
      const [insertedPayment] = await db
        .insert(payments)
        .values({
          orderId: createdResult.order.id,
          provider: 'RAZORPAY',
          providerOrderId: rzpOrder.id,
          amountPaise: rzpOrder.amount,
          currency: rzpOrder.currency,
          status: 'CREATED',
        })
        .returning();
      paymentRow = insertedPayment;
    } catch (err) {
      // Cancel & restock cleanly if gateway order creation fails
      await transitionOrderStatus({
        orderId: createdResult.order.id,
        newStatus: ORDER_STATUS.CANCELLED,
        actorUserId: params.userId,
        note: 'Cancelled automatically because Razorpay order creation failed',
        bypassStateCheck: true,
        silent: true,
      });
      await db
        .update(orders)
        .set({ paymentStatus: PAYMENT_STATUS.FAILED, updatedAt: new Date() })
        .where(eq(orders.id, createdResult.order.id));
      throw new DomainError(
        502,
        'PAYMENT_GATEWAY_ERROR',
        err instanceof Error ? err.message : 'Unable to initiate Razorpay checkout. Your items were restocked.',
      );
    }
  } else {
    const [insertedPayment] = await db
      .insert(payments)
      .values({
        orderId: createdResult.order.id,
        provider: 'COD',
        amountPaise: createdResult.order.grandTotalPaise,
        currency: 'INR',
        status: PAYMENT_STATUS.COD_PENDING,
      })
      .returning();
    paymentRow = insertedPayment;

    void enqueueOrderNotifications({
      orderId: createdResult.order.id,
      orderNumber: createdResult.order.orderNumber,
      eventKind: 'PLACED',
      newStatus: ORDER_STATUS.PLACED,
      grandTotalPaise: createdResult.order.grandTotalPaise,
      customerName: createdResult.customerName,
      customerPhone: createdResult.customerPhone,
    });
  }

  return { order: createdResult.order, payment: paymentRow, deduplicated: false };
}

export async function transitionOrderStatus(params: {
  orderId: string;
  newStatus: OrderStatus;
  actorUserId: string;
  note?: string;
  isCustomer?: boolean;
  bypassStateCheck?: boolean;
  /** Skip customer/owner notifications (e.g. an unpaid online order that never really got placed). */
  silent?: boolean;
  /** Only transition when the order is currently in this status; otherwise no-op. */
  onlyIfFromStatus?: OrderStatus;
  /** Only transition when the order has not been paid; otherwise no-op (checked under row lock). */
  onlyIfUnpaid?: boolean;
}) {
  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, params.orderId))
      .for('update');

    if (!order) {
      throw new DomainError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    }

    const fromStatus = order.orderStatus as OrderStatus;
    if (fromStatus === params.newStatus) {
      return { order, changed: false };
    }
    if (params.onlyIfFromStatus && fromStatus !== params.onlyIfFromStatus) {
      return { order, changed: false };
    }
    if (params.onlyIfUnpaid && order.paymentStatus === PAYMENT_STATUS.PAID) {
      return { order, changed: false };
    }

    if (params.isCustomer) {
      if (order.userId !== params.actorUserId) {
        throw new DomainError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }
      if (params.newStatus !== ORDER_STATUS.CANCELLED || !canCustomerCancel(fromStatus)) {
        throw new DomainError(400, 'INVALID_TRANSITION', 'This order can no longer be cancelled.');
      }
    } else if (!params.bypassStateCheck && !canTransitionOrder(fromStatus, params.newStatus)) {
      throw new DomainError(
        400,
        'INVALID_TRANSITION',
        `Cannot move order from ${fromStatus} to ${params.newStatus}.`,
      );
    }

    const updates: Partial<typeof orders.$inferInsert> = {
      orderStatus: params.newStatus,
      updatedAt: new Date(),
    };

    if (params.newStatus === ORDER_STATUS.PLACED && !order.placedAt) {
      updates.placedAt = new Date();
    }
    if (params.newStatus === ORDER_STATUS.DELIVERED) {
      updates.deliveredAt = new Date();
    }
    if (params.newStatus === ORDER_STATUS.CANCELLED) {
      updates.cancelledAt = new Date();
      updates.cancelledReason = params.note ?? 'Cancelled';

      // Restock items atomically
      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.variantId));

      for (const item of items) {
        const [variant] = await tx
          .select()
          .from(productVariants)
          .where(eq(productVariants.id, item.variantId))
          .for('update');
        if (variant) {
          const restocked = variant.stockQty + item.quantity;
          await tx
            .update(productVariants)
            .set({ stockQty: restocked, updatedAt: new Date() })
            .where(eq(productVariants.id, variant.id));

          await tx.insert(inventoryMovements).values({
            variantId: variant.id,
            orderId: order.id,
            actorUserId: params.actorUserId,
            movementType: MOVEMENT_TYPES.ORDER_CANCELLATION_RESTOCK,
            qtyDelta: item.quantity,
            qtyAfter: restocked,
            reason: `Cancelled ${order.orderNumber}`,
          });
        }
        await tx
          .update(products)
          .set({ soldCount: sql`GREATEST(0, ${products.soldCount} - ${item.quantity})` })
          .where(eq(products.id, item.productId));
      }

      // Release coupon redemption
      const [redemption] = await tx
        .select()
        .from(couponRedemptions)
        .where(and(eq(couponRedemptions.orderId, order.id), eq(couponRedemptions.status, 'APPLIED')))
        .limit(1);

      if (redemption) {
        await tx
          .update(couponRedemptions)
          .set({ status: 'RELEASED' })
          .where(eq(couponRedemptions.id, redemption.id));
        await tx
          .update(coupons)
          .set({ usedCount: sql`GREATEST(0, ${coupons.usedCount} - 1)` })
          .where(eq(coupons.id, redemption.couponId));
      }
    }

    const [updated] = await tx
      .update(orders)
      .set(updates)
      .where(eq(orders.id, order.id))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      fromStatus,
      toStatus: params.newStatus,
      note: params.note ?? null,
      changedByUserId: params.actorUserId,
    });

    return { order: updated, changed: true };
  });

  if (!params.silent && result.changed && result.order.orderStatus !== ORDER_STATUS.PENDING_PAYMENT) {
    const cust = result.order.customerSnapshot as { name: string; phone?: string | null };
    void enqueueOrderNotifications({
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      eventKind: result.order.orderStatus === ORDER_STATUS.PLACED ? 'PLACED' : 'STATUS_UPDATED',
      newStatus: result.order.orderStatus as OrderStatus,
      grandTotalPaise: result.order.grandTotalPaise,
      customerName: cust.name,
      customerPhone: cust.phone,
    });
  }

  return result.order;
}
