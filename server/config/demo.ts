// Public demo mode: one-click "Admin demo" sign-in for reviewers, with server-side limits.
import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';

/** The shared demo admin account. It has no usable password: it can only be entered via /auth/demo-login. */
export const DEMO_ADMIN_EMAIL = 'demo-admin@yellomart.test';
export const DEMO_ADMIN_NAME = 'Demo Admin';

/** Turned on per environment with DEMO_LOGIN_ENABLED=true (set on the public demo deployment). */
export function isDemoLoginEnabled(): boolean {
  return (process.env['DEMO_LOGIN_ENABLED'] ?? '').trim().toLowerCase() === 'true';
}

export function isDemoUser(user: { email?: string | null } | undefined): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === DEMO_ADMIN_EMAIL);
}

/**
 * Mock customers use the reserved fake range 90000 00000 – 90000 09999.
 * WhatsApp messages to these numbers are never sent through the store's real phone.
 */
export function isDemoPhone(phone: string | null | undefined): boolean {
  const digits = String(phone ?? '').replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^90000\d{5}$/.test(national);
}

/**
 * Admin actions the demo account may NOT perform. Everything else (orders, drivers, stock,
 * products, coupons, suppliers, purchase orders, support tickets, banners) stays usable.
 */
const BLOCKED: Array<{ methods: string[] | '*'; pattern: RegExp; reason: string }> = [
  // Includes GET: the status reveals the store owner's linked phone number.
  { methods: '*', pattern: /^\/whatsapp(\/|$)/, reason: 'WhatsApp connection is managed by the store owner.' },
  { methods: ['POST'], pattern: /^\/notifications\/[^/]+\/retry$/, reason: 'Re-sending WhatsApp messages is disabled in the demo.' },
  { methods: ['PATCH', 'PUT', 'POST'], pattern: /^\/settings$/, reason: 'Store settings are read-only in the demo.' },
  { methods: ['POST', 'PATCH', 'PUT', 'DELETE'], pattern: /^\/delivery-slots(\/|$)/, reason: 'Delivery slots are read-only in the demo.' },
  { methods: ['POST'], pattern: /^\/upload$/, reason: 'Image uploads are disabled in the demo.' },
  { methods: ['POST'], pattern: /^\/products\/import$/, reason: 'Bulk import is disabled in the demo.' },
  { methods: ['POST'], pattern: /^\/orders\/[^/]+\/partial-refund$/, reason: 'Refunds are disabled in the demo.' },
  { methods: ['DELETE'], pattern: /.*/, reason: 'Deleting records is disabled in the demo.' },
];

/** Mount after requireAuth on the admin router. Paths are relative to /api/v1/admin. */
export function demoAdminGuard(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!isDemoUser(req.user)) {
    next();
    return;
  }
  const method = req.method.toUpperCase();
  const rule = BLOCKED.find(
    (r) => (r.methods === '*' || r.methods.includes(method)) && r.pattern.test(req.path),
  );
  if (rule) {
    res.status(403).json({ error: { code: 'DEMO_RESTRICTED', message: `Demo mode: ${rule.reason}` } });
    return;
  }
  next();
}
