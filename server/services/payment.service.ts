import { and, eq, lt, ne } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { orders, payments } from '../../src/db/schema.ts';
import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from '../../shared/constants.ts';
import { logger } from '../utils/logger.ts';
import { DomainError, transitionOrderStatus } from './order.service.ts';

/**
 * Shared Razorpay state changes used by the /verify route, the webhook and the
 * stale-order sweeper. Every function here is idempotent: calling it twice (double
 * verify, webhook retry, verify + webhook racing) leaves the same end state.
 */

export type CaptureOutcome =
  | 'PLACED' // order moved PENDING_PAYMENT -> PLACED now
  | 'ALREADY_CAPTURED' // nothing new (double verify / duplicate webhook)
  | 'PAID_AFTER_CANCEL' // money arrived for an order that was already cancelled/expired: refund needed
  | 'AMOUNT_MISMATCH' // gateway amount differs from what the server stored: not marked paid
  | 'NOT_FOUND';

export async function recordRazorpayCapture(params: {
  providerOrderId: string;
  providerPaymentId: string;
  signature?: string | null;
  via: 'SIGNATURE' | 'WEBHOOK';
  /** Amount reported by Razorpay (webhook). Compared with the server-side amount; never taken from the browser. */
  gatewayAmountPaise?: number | null;
  actorUserId?: string;
}): Promise<{ outcome: CaptureOutcome; orderId: string | null }> {
  const txResult = await db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.providerOrderId, params.providerOrderId))
      .limit(1);
    if (!payment) return { outcome: 'NOT_FOUND' as const, orderId: null, userId: null, orderStatus: null };

    // Lock the order row first: serialises with abandon/expire which also lock it.
    const [order] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).for('update');
    if (!order) return { outcome: 'NOT_FOUND' as const, orderId: null, userId: null, orderStatus: null };

    if (
      params.gatewayAmountPaise != null &&
      (Number(params.gatewayAmountPaise) !== payment.amountPaise || order.grandTotalPaise !== payment.amountPaise)
    ) {
      logger.error('Razorpay amount mismatch; payment NOT marked as paid', undefined, {
        orderId: order.id,
        expectedPaise: payment.amountPaise,
        gatewayPaise: params.gatewayAmountPaise,
      });
      return { outcome: 'AMOUNT_MISMATCH' as const, orderId: order.id, userId: order.userId, orderStatus: order.orderStatus };
    }

    const alreadyCaptured = payment.status === 'CAPTURED';
    const via =
      payment.verifiedVia && payment.verifiedVia !== params.via ? 'BOTH' : (payment.verifiedVia ?? params.via);

    await tx
      .update(payments)
      .set({
        // Keep the first captured payment id; an order can only be captured once.
        providerPaymentId: payment.providerPaymentId ?? params.providerPaymentId,
        providerSignature: params.signature ?? payment.providerSignature,
        status: 'CAPTURED',
        verifiedVia: via,
        failureReason: null,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));

    if (order.paymentStatus !== PAYMENT_STATUS.PAID) {
      await tx
        .update(orders)
        .set({ paymentStatus: PAYMENT_STATUS.PAID, updatedAt: new Date() })
        .where(eq(orders.id, order.id));
    }

    return {
      outcome: alreadyCaptured ? ('ALREADY_CAPTURED' as const) : null,
      orderId: order.id,
      userId: order.userId,
      orderStatus: order.orderStatus,
    };
  });

  if (txResult.outcome === 'NOT_FOUND' || txResult.outcome === 'AMOUNT_MISMATCH') {
    return { outcome: txResult.outcome, orderId: txResult.orderId };
  }
  const orderId = txResult.orderId!;

  if (txResult.orderStatus === ORDER_STATUS.CANCELLED) {
    logger.warn('Razorpay payment captured for a CANCELLED order: refund it from the Razorpay dashboard', {
      orderId,
      providerOrderId: params.providerOrderId,
      providerPaymentId: params.providerPaymentId,
    });
    return { outcome: 'PAID_AFTER_CANCEL', orderId };
  }

  if (txResult.orderStatus === ORDER_STATUS.PENDING_PAYMENT) {
    try {
      const updated = await transitionOrderStatus({
        orderId,
        newStatus: ORDER_STATUS.PLACED,
        actorUserId: params.actorUserId ?? txResult.userId!,
        note: params.via === 'SIGNATURE' ? 'Payment verified via Razorpay signature' : 'Confirmed via Razorpay webhook',
        onlyIfFromStatus: ORDER_STATUS.PENDING_PAYMENT,
      });
      if (updated.orderStatus === ORDER_STATUS.CANCELLED) {
        return { outcome: 'PAID_AFTER_CANCEL', orderId };
      }
      return { outcome: txResult.outcome ?? 'PLACED', orderId };
    } catch (err) {
      if (err instanceof DomainError && err.code === 'INVALID_TRANSITION') {
        return { outcome: 'PAID_AFTER_CANCEL', orderId };
      }
      throw err;
    }
  }

  return { outcome: 'ALREADY_CAPTURED', orderId };
}

/**
 * payment.failed is per *attempt*: the shopper can retry inside the same Checkout popup,
 * so the order is NOT cancelled here. Closing the popup (abandon) or the sweeper cancels it.
 */
export async function markRazorpayAttemptFailed(params: { providerOrderId: string; reason: string }) {
  const [payment] = await db
    .update(payments)
    .set({ status: 'FAILED', failureReason: params.reason.slice(0, 500), updatedAt: new Date() })
    .where(and(eq(payments.providerOrderId, params.providerOrderId), ne(payments.status, 'CAPTURED')))
    .returning();
  if (payment) {
    await db
      .update(orders)
      .set({ paymentStatus: PAYMENT_STATUS.FAILED, updatedAt: new Date() })
      .where(and(eq(orders.id, payment.orderId), ne(orders.paymentStatus, PAYMENT_STATUS.PAID)));
  }
}

/**
 * Cancel an unpaid online order: restocks items, releases the coupon, marks payment failed.
 * No-op if the order is no longer PENDING_PAYMENT or has been paid meanwhile.
 */
export async function abandonRazorpayOrder(params: { orderId: string; actorUserId: string; reason: string }) {
  const updated = await transitionOrderStatus({
    orderId: params.orderId,
    newStatus: ORDER_STATUS.CANCELLED,
    actorUserId: params.actorUserId,
    note: params.reason,
    onlyIfFromStatus: ORDER_STATUS.PENDING_PAYMENT,
    onlyIfUnpaid: true,
    silent: true,
  });
  if (updated.orderStatus === ORDER_STATUS.CANCELLED) {
    await db
      .update(payments)
      .set({ status: 'FAILED', failureReason: params.reason.slice(0, 500), updatedAt: new Date() })
      .where(and(eq(payments.orderId, updated.id), ne(payments.status, 'CAPTURED')));
    await db
      .update(orders)
      .set({ paymentStatus: PAYMENT_STATUS.FAILED, updatedAt: new Date() })
      .where(and(eq(orders.id, updated.id), ne(orders.paymentStatus, PAYMENT_STATUS.PAID)));
  }
  const [fresh] = await db.select().from(orders).where(eq(orders.id, updated.id)).limit(1);
  return fresh ?? updated;
}

/** Cancel online orders that stayed unpaid for too long (browser closed, network died, ...). */
export async function expireStalePendingPayments(maxAgeMinutes = 30): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000);
  const stale = await db
    .select({ id: orders.id, userId: orders.userId })
    .from(orders)
    .where(
      and(
        eq(orders.orderStatus, ORDER_STATUS.PENDING_PAYMENT),
        eq(orders.paymentMethod, PAYMENT_METHOD.RAZORPAY),
        lt(orders.createdAt, cutoff),
      ),
    )
    .limit(100);

  let cancelled = 0;
  for (const row of stale) {
    try {
      const result = await abandonRazorpayOrder({
        orderId: row.id,
        actorUserId: row.userId,
        reason: `Payment not completed within ${maxAgeMinutes} minutes`,
      });
      if (result.orderStatus === ORDER_STATUS.CANCELLED) cancelled++;
    } catch (err) {
      logger.error('Failed to expire stale pending-payment order', err, { orderId: row.id });
    }
  }
  if (cancelled > 0) logger.info('Expired unpaid online orders', { cancelled });
  return cancelled;
}
