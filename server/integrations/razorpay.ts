import Razorpay from 'razorpay';
import { env, isRazorpayConfigured } from '../config/env.ts';
import { verifyHmacSha256 } from '../utils/crypto.ts';

let client: Razorpay | null = null;

function getClient(): Razorpay {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay credentials are not configured on the server.');
  }
  if (!client) {
    client = new Razorpay({
      key_id: env.razorpayKeyId,
      key_secret: env.razorpayKeySecret,
    });
  }
  return client;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; status: string }> {
  const rzp = getClient();
  // Razorpay requires an integer amount in paise, minimum 100 (Rs 1).
  if (!Number.isInteger(params.amountPaise) || params.amountPaise < 100) {
    throw new Error('Online payment needs an order total of at least Rs 1.00.');
  }
  const order = await rzp.orders.create({
    amount: params.amountPaise,
    currency: 'INR',
    // Razorpay rejects receipts longer than 40 characters.
    receipt: params.receipt.slice(0, 40),
    notes: params.notes ?? {},
  });
  return {
    id: order.id,
    amount: Number(order.amount),
    currency: order.currency,
    status: order.status,
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  if (!isRazorpayConfigured()) return false;
  return computeAndCompareCheckoutSignature(params, env.razorpayKeySecret);
}

/**
 * Pure signature check (no env access) so it can be unit tested with fake secrets.
 * Razorpay Checkout signature = HMAC_SHA256(`${order_id}|${payment_id}`, key_secret) as lowercase hex.
 */
export function computeAndCompareCheckoutSignature(
  params: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string },
  keySecret: string,
): boolean {
  const payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
  return verifyHmacSha256(payload, keySecret, params.razorpaySignature.trim().toLowerCase());
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
): boolean {
  return verifyWebhookSignatureWithSecret(rawBody, signatureHeader, env.razorpayWebhookSecret);
}

/** Webhook signature = HMAC_SHA256(raw request body bytes, webhook_secret) as lowercase hex. */
export function verifyWebhookSignatureWithSecret(
  rawBody: Buffer | string,
  signatureHeader: string,
  webhookSecret: string,
): boolean {
  if (!webhookSecret) return false;
  return verifyHmacSha256(rawBody, webhookSecret, signatureHeader.trim().toLowerCase());
}
