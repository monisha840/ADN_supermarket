import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { eq } from 'drizzle-orm';
import { apiRouter } from './server/routes/api.ts';
import { adminRouter } from './server/routes/admin.ts';
import { verifyRazorpayWebhookSignature } from './server/integrations/razorpay.ts';
import { db } from './src/db/index.ts';
import { orders, payments, paymentWebhookEvents } from './src/db/schema.ts';
import { transitionOrderStatus } from './server/services/order.service.ts';
import { ORDER_STATUS, PAYMENT_STATUS } from './shared/constants.ts';
import { logger } from './server/utils/logger.ts';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const isProd = process.env['NODE_ENV'] === 'production';

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);

// Razorpay Webhook MUST receive raw body BEFORE express.json()
app.post(
  '/api/v1/webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] ?? '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));

    const valid = verifyRazorpayWebhookSignature(rawBody, signature);
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    const eventType = String(parsedPayload['event'] ?? 'unknown');
    const providerEventId =
      eventIdHeader || `${eventType}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

    try {
      // Idempotency guard
      const [logged] = await db
        .insert(paymentWebhookEvents)
        .values({
          provider: 'RAZORPAY',
          providerEventId,
          eventType,
          signatureValid: valid,
          payloadJson: parsedPayload,
          processingStatus: valid ? 'RECEIVED' : 'FAILED',
          errorMessage: valid ? null : 'Invalid webhook signature',
        })
        .onConflictDoNothing()
        .returning();

      if (!valid) {
        res.status(401).json({ error: 'Invalid signature' });
        return;
      }

      if (!logged) {
        // Duplicate webhook event already processed
        res.status(200).json({ ok: true, deduplicated: true });
        return;
      }

      const payload = parsedPayload['payload'] as
        | { payment?: { entity?: { id?: string; order_id?: string; status?: string; error_description?: string } } }
        | undefined;
      const entity = payload?.payment?.entity;

      if (entity?.order_id) {
        const [paymentRow] = await db
          .select()
          .from(payments)
          .where(eq(payments.providerOrderId, entity.order_id))
          .limit(1);

        if (paymentRow) {
          if (eventType === 'payment.captured' && paymentRow.status !== 'CAPTURED') {
            await db
              .update(payments)
              .set({
                providerPaymentId: entity.id ?? paymentRow.providerPaymentId,
                status: 'CAPTURED',
                verifiedVia: paymentRow.verifiedVia === 'SIGNATURE' ? 'BOTH' : 'WEBHOOK',
                updatedAt: new Date(),
              })
              .where(eq(payments.id, paymentRow.id));

            const [orderRow] = await db.select().from(orders).where(eq(orders.id, paymentRow.orderId)).limit(1);
            if (orderRow) {
              await db
                .update(orders)
                .set({ paymentStatus: PAYMENT_STATUS.PAID, updatedAt: new Date() })
                .where(eq(orders.id, orderRow.id));
              if (orderRow.orderStatus === ORDER_STATUS.PENDING_PAYMENT) {
                await transitionOrderStatus({
                  orderId: orderRow.id,
                  newStatus: ORDER_STATUS.PLACED,
                  actorUserId: orderRow.userId,
                  note: 'Confirmed via Razorpay webhook',
                });
              }
            }
          } else if (eventType === 'payment.failed' && paymentRow.status !== 'CAPTURED') {
            await db
              .update(payments)
              .set({
                status: 'FAILED',
                failureReason: entity.error_description ?? 'Payment failed',
                updatedAt: new Date(),
              })
              .where(eq(payments.id, paymentRow.id));

            await db
              .update(orders)
              .set({ paymentStatus: PAYMENT_STATUS.FAILED, updatedAt: new Date() })
              .where(eq(orders.id, paymentRow.orderId));
          }
        }
      }

      await db
        .update(paymentWebhookEvents)
        .set({ processingStatus: 'PROCESSED', processedAt: new Date() })
        .where(eq(paymentWebhookEvents.id, logged.id));

      res.status(200).json({ ok: true });
    } catch (err) {
      logger.error('Razorpay webhook error', err);
      res.status(500).json({ error: 'Webhook processing error' });
    }
  },
);

app.use(express.json({ limit: '2mb' }));

// Rate limits on auth & checkout mutations
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute and try again.' } },
});
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/register', authLimiter);

// Safe static serving for dev image uploads (strict path confinement)
const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.get('/uploads/:filename', (req, res) => {
  const safeName = path.basename(String(req.params['filename']));
  const fullPath = path.resolve(uploadsDir, safeName);
  if (!fullPath.startsWith(uploadsDir + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).end();
    return;
  }
  res.sendFile(fullPath);
});

app.use('/api/v1/admin', adminRouter);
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

async function start() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`YelloMart server listening on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
