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
  const order = await rzp.orders.create({
    amount: params.amountPaise,
    currency: 'INR',
    receipt: params.receipt,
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
  const payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
  return verifyHmacSha256(payload, env.razorpayKeySecret, params.razorpaySignature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
): boolean {
  if (!env.razorpayWebhookSecret) return false;
  return verifyHmacSha256(rawBody, env.razorpayWebhookSecret, signatureHeader);
}
