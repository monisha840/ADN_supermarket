/**
 * Razorpay self-test. Never talks to Razorpay: every secret below is a locally invented fake.
 *
 *   Part 1 (always):  signature helpers vs known HMAC-SHA256 vectors.
 *   Part 2 (if a server answers at SELFTEST_URL): signed / unsigned / duplicate webhook POSTs.
 *   Part 3 (--db):    full payment lifecycle on throw-away orders in your local Postgres
 *                     (capture via webhook, amount mismatch, double delivery, payment.failed,
 *                     abandon + restock, verify-after-cancel). Test rows are deleted afterwards.
 *
 * Usage:
 *   # terminal 1 - a throw-away server with FAKE secrets (does not touch your normal :3000 server)
 *   PORT=3300 RAZORPAY_KEY_ID=rzp_test_selftest RAZORPAY_KEY_SECRET=selftest_key_secret \
 *     RAZORPAY_WEBHOOK_SECRET=selftest_whsec_local_only npx tsx server.ts
 *   # terminal 2
 *   npx tsx scripts/razorpay-selftest.ts          # parts 1 + 2
 *   npx tsx scripts/razorpay-selftest.ts --db     # parts 1 + 2 + 3
 *
 * Env: SELFTEST_URL (default http://localhost:3300), SELFTEST_WEBHOOK_SECRET (default selftest_whsec_local_only)
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { verifyHmacSha256 } from '../server/utils/crypto.ts';
import {
  computeAndCompareCheckoutSignature,
  verifyWebhookSignatureWithSecret,
} from '../server/integrations/razorpay.ts';

const BASE_URL = (process.env['SELFTEST_URL'] ?? 'http://localhost:3300').replace(/\/+$/, '');
const WEBHOOK_SECRET = process.env['SELFTEST_WEBHOOK_SECRET'] ?? 'selftest_whsec_local_only';
const KEY_SECRET = 'selftest_key_secret';
const RUN_DB = process.argv.includes('--db');

let passed = 0;
let failed = 0;
let skipped = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail !== undefined ? `  -> ${JSON.stringify(detail)}` : ''}`);
  }
}
function skip(name: string, why: string) {
  skipped++;
  console.log(`  SKIP  ${name} (${why})`);
}
const hmacHex = (secret: string, data: string | Buffer) =>
  crypto.createHmac('sha256', secret).update(data).digest('hex');

// ---------------------------------------------------------------- Part 1
function part1() {
  console.log('\nPart 1: signature functions (offline)');

  // RFC 4231 test case 2: key "Jefe", data "what do ya want for nothing?"
  const rfcExpected = '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843';
  check('HMAC-SHA256 RFC 4231 #2 vector matches node crypto', hmacHex('Jefe', 'what do ya want for nothing?') === rfcExpected);
  check('verifyHmacSha256 accepts RFC 4231 #2', verifyHmacSha256('what do ya want for nothing?', 'Jefe', rfcExpected));
  check('verifyHmacSha256 rejects 1-char change', !verifyHmacSha256('what do ya want for nothing?', 'Jefe', rfcExpected.slice(0, -1) + '4'));
  check('verifyHmacSha256 rejects truncated signature', !verifyHmacSha256('what do ya want for nothing?', 'Jefe', rfcExpected.slice(0, 32)));
  check('verifyHmacSha256 rejects empty secret', !verifyHmacSha256('x', '', hmacHex('', 'x')));
  check('verifyHmacSha256 rejects empty signature', !verifyHmacSha256('x', 'k', ''));

  // Checkout signature: HMAC(order_id + "|" + payment_id, key_secret)
  const orderId = 'order_SELFTEST0000001';
  const paymentId = 'pay_SELFTEST0000001';
  const sig = hmacHex(KEY_SECRET, `${orderId}|${paymentId}`);
  const ok = (s: string, o = orderId, p = paymentId, k = KEY_SECRET) =>
    computeAndCompareCheckoutSignature({ razorpayOrderId: o, razorpayPaymentId: p, razorpaySignature: s }, k);
  check('checkout signature: valid accepted', ok(sig));
  check('checkout signature: upper-case hex accepted', ok(sig.toUpperCase()));
  check('checkout signature: wrong key secret rejected', !ok(sig, orderId, paymentId, 'another_secret'));
  check('checkout signature: swapped ids rejected', !ok(sig, paymentId, orderId));
  check('checkout signature: other payment id rejected', !ok(sig, orderId, 'pay_SELFTEST0000002'));
  check('checkout signature: "order|payment" order matters (no "payment|order")', !ok(hmacHex(KEY_SECRET, `${paymentId}|${orderId}`)));

  // Webhook signature: HMAC(raw body bytes, webhook_secret)
  const body = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_X","amount":100}}}}');
  const wsig = hmacHex(WEBHOOK_SECRET, body);
  check('webhook signature: valid accepted', verifyWebhookSignatureWithSecret(body, wsig, WEBHOOK_SECRET));
  const reformatted = Buffer.from(JSON.stringify(JSON.parse(body.toString()), null, 2));
  check('webhook signature: re-serialised JSON rejected (must use raw body)', !verifyWebhookSignatureWithSecret(reformatted, wsig, WEBHOOK_SECRET));
  check('webhook signature: wrong secret rejected', !verifyWebhookSignatureWithSecret(body, wsig, 'nope'));
  check('webhook signature: missing secret rejected', !verifyWebhookSignatureWithSecret(body, wsig, ''));
  check('webhook signature: key secret is NOT accepted as webhook secret', !verifyWebhookSignatureWithSecret(body, hmacHex(KEY_SECRET, body), WEBHOOK_SECRET));
}

// ---------------------------------------------------------------- Part 2 helpers
async function postWebhook(payload: unknown, opts: { eventId?: string; secret?: string; signature?: string } = {}) {
  const raw = JSON.stringify(payload);
  const signature = opts.signature ?? hmacHex(opts.secret ?? WEBHOOK_SECRET, raw);
  const res = await fetch(`${BASE_URL}/api/v1/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Razorpay-Signature': signature,
      ...(opts.eventId ? { 'X-Razorpay-Event-Id': opts.eventId } : {}),
    },
    body: raw,
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  return { status: res.status, json };
}

function capturedEvent(orderId: string, paymentId: string, amount: number, event = 'payment.captured') {
  return {
    entity: 'event',
    event,
    payload: { payment: { entity: { id: paymentId, entity: 'payment', order_id: orderId, amount, currency: 'INR', status: 'captured' } } },
    created_at: Math.floor(Date.now() / 1000),
  };
}
function failedEvent(orderId: string, paymentId: string, amount: number) {
  return {
    entity: 'event',
    event: 'payment.failed',
    payload: {
      payment: {
        entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'failed', error_description: 'Selftest: card declined' },
      },
    },
  };
}
const runTag = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
const evt = (n: string) => `evt_selftest_${runTag}_${n}`;

async function serverUp(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/api/v1/webhooks/razorpay`, { method: 'GET' });
    return res.status > 0;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Part 2
async function part2(): Promise<boolean> {
  console.log(`\nPart 2: webhook endpoint at ${BASE_URL}`);
  if (!(await serverUp())) {
    skip('webhook HTTP tests', `no server at ${BASE_URL}; start one with RAZORPAY_WEBHOOK_SECRET=${WEBHOOK_SECRET} PORT=3300`);
    return false;
  }

  const unknown = capturedEvent('order_SELFTEST_UNKNOWN', 'pay_SELFTEST_UNKNOWN', 100);

  const bad = await postWebhook(unknown, { eventId: evt('forged'), secret: 'attacker_guess' });
  check('unsigned/forged webhook -> 401', bad.status === 401, bad);
  if (bad.status !== 401) return true;

  const noSig = await postWebhook(unknown, { eventId: evt('nosig'), signature: '' });
  check('missing signature header -> 401', noSig.status === 401, noSig);

  const good = await postWebhook(unknown, { eventId: evt('forged') });
  check('genuine event with an id a forger used first is still processed (not deduped)', good.status === 200 && !good.json['deduplicated'], good);
  if (good.status === 401) {
    console.log(`        hint: the server's RAZORPAY_WEBHOOK_SECRET must equal SELFTEST_WEBHOOK_SECRET (${WEBHOOK_SECRET})`);
    return true;
  }
  check('unknown Razorpay order -> 200 outcome NOT_FOUND', good.json['outcome'] === 'NOT_FOUND', good);

  const dup = await postWebhook(unknown, { eventId: evt('forged') });
  check('same event id delivered twice -> deduplicated', dup.status === 200 && dup.json['deduplicated'] === true, dup);

  const other = await postWebhook({ event: 'refund.created', payload: {} }, { eventId: evt('other') });
  check('unhandled event type -> 200 IGNORED', other.status === 200 && other.json['outcome'] === 'IGNORED', other);
  return true;
}

// ---------------------------------------------------------------- Part 3
async function part3(serverAvailable: boolean) {
  console.log('\nPart 3: payment lifecycle on throw-away DB orders (--db)');
  if (!RUN_DB) {
    skip('DB lifecycle', 'pass --db to run');
    return;
  }
  if (!serverAvailable) {
    skip('DB lifecycle', 'needs the server from part 2');
    return;
  }
  if ((process.env['WHATSAPP_MODE'] ?? 'mock').toLowerCase() !== 'mock' && !process.argv.includes('--allow-notify')) {
    skip('DB lifecycle', 'WHATSAPP_MODE is not "mock": placing a test order could send a real WhatsApp message (use --allow-notify to override)');
    return;
  }

  const { and, eq, gt, inArray } = await import('drizzle-orm');
  const { db, pool } = await loadDb();
  const s = await import('../src/db/schema.ts');
  const { abandonRazorpayOrder, recordRazorpayCapture } = await import('../server/services/payment.service.ts');

  const createdOrderIds: string[] = [];
  let variantRestore: { id: string; stockQty: number; productId: string; soldCount: number } | null = null;

  try {
    const [user] = await db.select().from(s.users).limit(1);
    const [variant] = await db
      .select()
      .from(s.productVariants)
      .where(and(eq(s.productVariants.isActive, true), gt(s.productVariants.stockQty, 5)))
      .limit(1);
    if (!user || !variant) {
      skip('DB lifecycle', 'need at least one user and one active variant with stock > 5 (run the seed)');
      return;
    }
    const [product] = await db.select().from(s.products).where(eq(s.products.id, variant.productId)).limit(1);
    variantRestore = { id: variant.id, stockQty: variant.stockQty, productId: variant.productId, soldCount: product?.soldCount ?? 0 };

    const qty = 2;
    const amount = variant.sellingPricePaise * qty;

    async function makeOrder(n: string) {
      const providerOrderId = `order_SELFTEST_${runTag}_${n}`;
      const [order] = await db
        .insert(s.orders)
        .values({
          orderNumber: `SELFTEST-${runTag}-${n}`,
          userId: user!.id,
          idempotencyKey: `selftest-${runTag}-${n}`,
          orderStatus: 'PENDING_PAYMENT',
          paymentMethod: 'RAZORPAY',
          paymentStatus: 'PENDING',
          subtotalMrpPaise: variant!.mrpPaise * qty,
          subtotalSellingPaise: amount,
          productDiscountPaise: Math.max(0, (variant!.mrpPaise - variant!.sellingPricePaise) * qty),
          grandTotalPaise: amount,
          shippingAddressSnapshot: { label: 'Selftest', recipientName: 'Selftest', phone: '', line1: 'n/a', city: 'n/a', state: 'n/a', postalCode: '000000' },
          customerSnapshot: { name: 'Razorpay Selftest', email: 'selftest@example.invalid', phone: null },
        })
        .returning();
      createdOrderIds.push(order.id);
      await db.insert(s.orderItems).values({
        orderId: order.id,
        productId: variant!.productId,
        variantId: variant!.id,
        categoryNameSnapshot: 'Selftest',
        productNameSnapshot: 'Selftest item',
        variantLabelSnapshot: variant!.label,
        skuSnapshot: variant!.sku,
        mrpPaiseSnapshot: variant!.mrpPaise,
        unitPricePaiseSnapshot: variant!.sellingPricePaise,
        quantity: qty,
        lineTotalPaise: amount,
      });
      // mimic checkout's stock deduction
      const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.id, variant!.id));
      await db.update(s.productVariants).set({ stockQty: v.stockQty - qty }).where(eq(s.productVariants.id, variant!.id));
      await db.insert(s.payments).values({ orderId: order.id, provider: 'RAZORPAY', providerOrderId, amountPaise: amount, currency: 'INR', status: 'CREATED' });
      return { order, providerOrderId };
    }
    const orderRow = async (id: string) => (await db.select().from(s.orders).where(eq(s.orders.id, id)))[0];
    const stockNow = async () => (await db.select().from(s.productVariants).where(eq(s.productVariants.id, variant!.id)))[0].stockQty;

    // A: tampered amount, then real capture, then duplicate deliveries
    const A = await makeOrder('A');
    const mism = await postWebhook(capturedEvent(A.providerOrderId, `pay_SELFTEST_${runTag}_A`, amount - 100), { eventId: evt('A1') });
    check('A: captured webhook with wrong amount -> AMOUNT_MISMATCH, not paid', mism.json['outcome'] === 'AMOUNT_MISMATCH' && (await orderRow(A.order.id)).paymentStatus !== 'PAID', mism);
    const cap = await postWebhook(capturedEvent(A.providerOrderId, `pay_SELFTEST_${runTag}_A`, amount), { eventId: evt('A2') });
    const afterCap = await orderRow(A.order.id);
    check('A: payment.captured -> order PLACED + PAID', cap.json['outcome'] === 'PLACED' && afterCap.orderStatus === 'PLACED' && afterCap.paymentStatus === 'PAID', { cap, status: afterCap.orderStatus, pay: afterCap.paymentStatus });
    const paid = await postWebhook(capturedEvent(A.providerOrderId, `pay_SELFTEST_${runTag}_A`, amount, 'order.paid'), { eventId: evt('A3') });
    check('A: order.paid after capture -> ALREADY_CAPTURED (idempotent)', paid.json['outcome'] === 'ALREADY_CAPTURED', paid);
    const verifyTwice = await recordRazorpayCapture({ providerOrderId: A.providerOrderId, providerPaymentId: `pay_SELFTEST_${runTag}_A`, signature: 'x', via: 'SIGNATURE' });
    const [payA] = await db.select().from(s.payments).where(eq(s.payments.providerOrderId, A.providerOrderId));
    check('A: /verify after webhook -> ALREADY_CAPTURED, verifiedVia BOTH', verifyTwice.outcome === 'ALREADY_CAPTURED' && payA.verifiedVia === 'BOTH', { verifyTwice, via: payA.verifiedVia });
    const lateFail = await postWebhook(failedEvent(A.providerOrderId, `pay_SELFTEST_${runTag}_A2`, amount), { eventId: evt('A4') });
    check('A: late payment.failed does not downgrade a captured payment', lateFail.status === 200 && (await orderRow(A.order.id)).paymentStatus === 'PAID', lateFail);
    const abandonPaid = await abandonRazorpayOrder({ orderId: A.order.id, actorUserId: user.id, reason: 'selftest' });
    check('A: abandon on a paid order is a no-op', abandonPaid.orderStatus === 'PLACED', abandonPaid.orderStatus);

    // B: failed attempt, then shopper closes popup -> cancelled + restocked; late capture flagged
    const B = await makeOrder('B');
    const stockBeforeAbandon = await stockNow();
    const fail = await postWebhook(failedEvent(B.providerOrderId, `pay_SELFTEST_${runTag}_B`, amount), { eventId: evt('B1') });
    const afterFail = await orderRow(B.order.id);
    check('B: payment.failed -> paymentStatus FAILED, order still PENDING_PAYMENT (retry allowed)', fail.json['outcome'] === 'ATTEMPT_FAILED' && afterFail.paymentStatus === 'FAILED' && afterFail.orderStatus === 'PENDING_PAYMENT', { fail, afterFail: [afterFail.orderStatus, afterFail.paymentStatus] });
    const ab = await abandonRazorpayOrder({ orderId: B.order.id, actorUserId: user.id, reason: 'selftest abandon' });
    check('B: abandon -> CANCELLED', ab.orderStatus === 'CANCELLED', ab.orderStatus);
    check('B: abandon restocks the items', (await stockNow()) === stockBeforeAbandon + qty, { before: stockBeforeAbandon, after: await stockNow() });
    const ab2 = await abandonRazorpayOrder({ orderId: B.order.id, actorUserId: user.id, reason: 'selftest abandon again' });
    check('B: second abandon is a no-op (no double restock)', ab2.orderStatus === 'CANCELLED' && (await stockNow()) === stockBeforeAbandon + qty);
    const late = await postWebhook(capturedEvent(B.providerOrderId, `pay_SELFTEST_${runTag}_B2`, amount), { eventId: evt('B2') });
    const afterLate = await orderRow(B.order.id);
    check('B: capture after cancel -> PAID_AFTER_CANCEL (order stays cancelled, flagged for refund)', late.json['outcome'] === 'PAID_AFTER_CANCEL' && afterLate.orderStatus === 'CANCELLED' && afterLate.paymentStatus === 'PAID', { late, afterLate: [afterLate.orderStatus, afterLate.paymentStatus] });
    check('B: no extra stock movement on late capture', (await stockNow()) === stockBeforeAbandon + qty);
  } catch (err) {
    check('DB lifecycle ran without exceptions', false, err instanceof Error ? err.message : String(err));
  } finally {
    // cleanup
    try {
      if (createdOrderIds.length) {
        await db.delete(s.inventoryMovements).where(inArray(s.inventoryMovements.orderId, createdOrderIds));
        await db.delete(s.notificationEvents).where(inArray(s.notificationEvents.orderId, createdOrderIds));
        await db.delete(s.orderStatusHistory).where(inArray(s.orderStatusHistory.orderId, createdOrderIds));
        await db.delete(s.couponRedemptions).where(inArray(s.couponRedemptions.orderId, createdOrderIds));
        await db.delete(s.orderItems).where(inArray(s.orderItems.orderId, createdOrderIds));
        await db.delete(s.payments).where(inArray(s.payments.orderId, createdOrderIds));
        await db.delete(s.orders).where(inArray(s.orders.id, createdOrderIds));
      }
      await deleteSelftestWebhookRows();
      if (variantRestore) {
        await db.update(s.productVariants).set({ stockQty: variantRestore.stockQty }).where(eq(s.productVariants.id, variantRestore.id));
        await db.update(s.products).set({ soldCount: variantRestore.soldCount }).where(eq(s.products.id, variantRestore.productId));
      }
      console.log('  (test orders, webhook rows and stock changes cleaned up)');
    } catch (err) {
      console.log('  WARN cleanup failed:', err instanceof Error ? err.message : err);
    }
    await pool?.end().catch(() => undefined);
  }
}

async function loadDb() {
  const mod = (await import('../src/db/index.ts')) as unknown as { db: typeof import('../src/db/index.ts')['db'] };
  return { db: mod.db, pool: (globalThis as { _postgresPool?: { end: () => Promise<void> } })._postgresPool };
}

async function deleteSelftestWebhookRows() {
  const { like, or, sql } = await import('drizzle-orm');
  const { db } = await loadDb();
  const s = await import('../src/db/schema.ts');
  const pattern = `evt_selftest_${runTag}_%`;
  await db
    .delete(s.paymentWebhookEvents)
    .where(
      or(
        like(s.paymentWebhookEvents.providerEventId, pattern),
        sql`${s.paymentWebhookEvents.payloadJson}->>'claimedEventId' like ${pattern}`,
      ),
    );
}

async function cleanupPart2Rows() {
  // Part 2 rows (forged/unknown events) are harmless, but keep the table tidy when DB access exists.
  try {
    await deleteSelftestWebhookRows();
  } catch {
    /* ignore */
  }
}

async function main() {
  console.log('Razorpay self-test (offline: no request is ever sent to Razorpay)');
  part1();
  const up = await part2();
  await part3(up);
  if (up && !RUN_DB) {
    await cleanupPart2Rows();
    await (globalThis as { _postgresPool?: { end: () => Promise<void> } })._postgresPool?.end().catch(() => undefined);
  }
  console.log(`\nResult: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  process.exit(failed > 0 ? 1 : 0);
}

void main();
