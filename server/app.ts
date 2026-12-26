// Express application shared by the local server (server.ts) and the Vercel function (api/index.ts).
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { eq } from 'drizzle-orm';
import { apiRouter } from './routes/api.ts';
import { adminRouter } from './routes/admin.ts';
import { appRouter } from './routes/app.ts';
import { verifyRazorpayWebhookSignature } from './integrations/razorpay.ts';
import { env } from './config/env.ts';
import { db } from '../src/db/index.ts';
import { paymentWebhookEvents } from '../src/db/schema.ts';
import {
  expireStalePendingPayments,
  markRazorpayAttemptFailed,
  recordRazorpayCapture,
} from './services/payment.service.ts';
import { logger } from './utils/logger.ts';

export const app = express();

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    // Razorpay (bank / 3-D Secure windows) and Firebase Google sign-in open pop-ups and must keep a
    // handle to them. Helmet's default "same-origin" severs that link and leaves the pop-up blank.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  }),
);

// Razorpay Webhook MUST receive raw body BEFORE express.json()
// Signature = HMAC_SHA256(raw body bytes, RAZORPAY_WEBHOOK_SECRET). Never re-serialise the JSON before checking.
app.post(
  '/api/v1/webhooks/razorpay',
  express.raw({ type: '*/*', limit: '1mb' }),
  async (req, res) => {
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] ?? '').slice(0, 200);
    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Expected raw JSON body' });
      return;
    }
    const rawBody: Buffer = req.body;

    const valid = verifyRazorpayWebhookSignature(rawBody, signature);
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    const eventType = String(parsedPayload['event'] ?? 'unknown').slice(0, 100);
    const randomSuffix = `${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
    // Unsigned/forged requests must never claim a real event id, or they could block the genuine event via dedupe.
    const providerEventId = valid
      ? eventIdHeader || `${eventType}:${randomSuffix}`
      : `invalid:${randomSuffix}`;

    try {
      if (!valid) {
        await db
          .insert(paymentWebhookEvents)
          .values({
            provider: 'RAZORPAY',
            providerEventId,
            eventType,
            signatureValid: false,
            payloadJson: { event: eventType, claimedEventId: eventIdHeader || null },
            processingStatus: 'FAILED',
            errorMessage: 'Invalid webhook signature',
          })
          .onConflictDoNothing();
        res.status(401).json({ error: 'Invalid signature' });
        return;
      }

      // Idempotency guard: one row per Razorpay event id.
      let [logged] = await db
        .insert(paymentWebhookEvents)
        .values({
          provider: 'RAZORPAY',
          providerEventId,
          eventType,
          signatureValid: true,
          payloadJson: parsedPayload,
          processingStatus: 'RECEIVED',
        })
        .onConflictDoNothing()
        .returning();

      if (!logged) {
        const [existing] = await db
          .select()
          .from(paymentWebhookEvents)
          .where(eq(paymentWebhookEvents.providerEventId, providerEventId))
          .limit(1);
        if (!existing || existing.processingStatus === 'PROCESSED') {
          res.status(200).json({ ok: true, deduplicated: true });
          return;
        }
        // Earlier delivery crashed mid-way: processing is idempotent, so retry it.
        logged = existing;
      }

      const payload = parsedPayload['payload'] as
        | {
            payment?: {
              entity?: { id?: string; order_id?: string; status?: string; amount?: number; currency?: string; error_description?: string };
            };
          }
        | undefined;
      const entity = payload?.payment?.entity;
      let outcome = 'IGNORED';

      if (entity?.order_id && entity.id) {
        if (eventType === 'payment.captured' || eventType === 'order.paid') {
          if (entity.currency && entity.currency !== 'INR') {
            outcome = 'CURRENCY_MISMATCH';
          } else {
            const result = await recordRazorpayCapture({
              providerOrderId: entity.order_id,
              providerPaymentId: entity.id,
              via: 'WEBHOOK',
              gatewayAmountPaise: typeof entity.amount === 'number' ? entity.amount : null,
            });
            outcome = result.outcome;
          }
        } else if (eventType === 'payment.failed') {
          await markRazorpayAttemptFailed({
            providerOrderId: entity.order_id,
            reason: entity.error_description ?? 'Payment failed',
          });
          outcome = 'ATTEMPT_FAILED';
        }
      }

      await db
        .update(paymentWebhookEvents)
        .set({
          processingStatus: 'PROCESSED',
          processedAt: new Date(),
          errorMessage: outcome === 'AMOUNT_MISMATCH' || outcome === 'CURRENCY_MISMATCH' || outcome === 'PAID_AFTER_CANCEL' ? outcome : null,
        })
        .where(eq(paymentWebhookEvents.id, logged.id));

      res.status(200).json({ ok: true, outcome });
    } catch (err) {
      logger.error('Razorpay webhook error', err);
      res.status(500).json({ error: 'Webhook processing error' });
    }
  },
);

app.use(express.json({ limit: '2mb' }));

// Backstop for abandoned online payments while the app has traffic (Vercel's free plan only allows a daily cron).
// Throttled per instance; failures are logged, never surfaced to the request.
let lastSweepAt = 0;
app.use('/api', (_req, _res, next) => {
  const now = Date.now();
  if (process.env['VERCEL'] && now - lastSweepAt > 5 * 60_000) {
    lastSweepAt = now;
    expireStalePendingPayments(30).catch((err) => logger.error('Pending-payment sweep failed', err));
  }
  next();
});

// Rate limits on auth & checkout mutations
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' } },
});
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/register', authLimiter);
app.use('/api/v1/auth/demo-login', authLimiter);

// Safe static serving for dev image uploads (strict path confinement)
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (env.storageMode === 'local') {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.get('/uploads/:filename', (req, res) => {
  const safeName = path.basename(String(req.params['filename']));
  const fullPath = path.resolve(uploadsDir, safeName);
  if (!fullPath.startsWith(uploadsDir + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).end();
    return;
  }
  res.sendFile(fullPath);
});

// Vercel Cron (see vercel.json): release stock held by unpaid online orders.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; refuse anything else.
app.get('/api/v1/cron/expire-pending-payments', async (req, res) => {
  const secret = process.env['CRON_SECRET'];
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid cron secret.' } });
    return;
  }
  try {
    const expired = await expireStalePendingPayments(30);
    res.json({ data: { expired } });
  } catch (err) {
    logger.error('Pending-payment sweep failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Sweep failed.' } });
  }
});

app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/app', appRouter);
app.use('/api/v1', apiRouter);

// Error handler (including multer upload errors)
app.use((err: Error & { code?: string; name?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Unhandled API error', err);
  const isUploadError = err.name === 'MulterError' || err.message.startsWith('Only JPEG');
  if (isUploadError) {
    res.status(400).json({
      error: { code: 'UPLOAD_ERROR', message: err.message },
    });
    return;
  }
  res.status(500).json({
    error: { code: 'SERVER_ERROR', message: 'An unexpected error occurred.' },
  });
});
