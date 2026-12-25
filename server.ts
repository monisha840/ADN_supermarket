import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { app } from './server/app.ts';
import { isRazorpayConfigured } from './server/config/env.ts';
import { expireStalePendingPayments } from './server/services/payment.service.ts';
import { logger } from './server/utils/logger.ts';

// Local / self-hosted entry point. On Vercel, api/index.ts serves the same app and
// the static front end comes from the Vite build (dist/).
const PORT = Number(process.env['PORT'] ?? 3000);
const isProd = process.env['NODE_ENV'] === 'production';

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
    logger.info(`Razorpay online payments: ${isRazorpayConfigured() ? 'ENABLED' : 'disabled (no test keys)'}`);
  });

  // Unpaid online orders hold stock; release it if the shopper never finished paying.
  // (On Vercel the same job runs as a Vercel Cron hitting /api/v1/cron/expire-pending-payments.)
  const sweep = () => {
    expireStalePendingPayments(30).catch((err) => logger.error('Pending-payment sweep failed', err));
  };
  setTimeout(sweep, 60_000).unref();
  setInterval(sweep, 5 * 60_000).unref();
}

start().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
