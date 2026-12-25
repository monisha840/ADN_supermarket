/** Must match DEMO_ADMIN_EMAIL in server/config/demo.ts. */
export const DEMO_ADMIN_EMAIL = 'demo-admin@yellomart.test';

export function isDemoAccount(user: { email?: string | null } | null | undefined): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === DEMO_ADMIN_EMAIL);
}
