export const env = {
  nodeEnv: process.env['NODE_ENV'] ?? 'development',
  // A Vercel production deployment counts as production even though NODE_ENV is left unset there
  // (setting NODE_ENV=production in Vercel would make the install skip build tools).
  isProd: process.env['NODE_ENV'] === 'production' || process.env['VERCEL_ENV'] === 'production',
  port: Number(process.env['PORT'] ?? 3000),
  appUrl: process.env['APP_URL'] ?? 'http://localhost:3000',
  allowedOrigins: (process.env['ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  seedAdminEmail: (process.env['SEED_ADMIN_EMAIL'] ?? '').trim().toLowerCase(),
  // 'blob' = Vercel Blob (required on Vercel, whose disk is read-only); 'local' = ./uploads for development.
  storageMode: ((process.env['STORAGE_MODE'] ?? '').trim().toLowerCase() ||
    (process.env['BLOB_READ_WRITE_TOKEN'] ? 'blob' : 'local')) as 'blob' | 'local',
  razorpayKeyId: (process.env['RAZORPAY_KEY_ID'] ?? '').trim(),
  razorpayKeySecret: (process.env['RAZORPAY_KEY_SECRET'] ?? '').trim(),
  razorpayWebhookSecret: (process.env['RAZORPAY_WEBHOOK_SECRET'] ?? '').trim(),
  whatsappMode: (process.env['WHATSAPP_MODE'] ?? 'mock').trim().toLowerCase(),
  whatsappApiVersion: (process.env['WHATSAPP_API_VERSION'] ?? 'v21.0').trim(),
  whatsappPhoneNumberId: (process.env['WHATSAPP_PHONE_NUMBER_ID'] ?? '').trim(),
  whatsappAccessToken: (process.env['WHATSAPP_ACCESS_TOKEN'] ?? '').trim(),
  whatsappOwnerPhone: (process.env['WHATSAPP_OWNER_PHONE'] ?? '').trim(),
  whatsappTemplateOwnerNewOrder:
    (process.env['WHATSAPP_TEMPLATE_OWNER_NEW_ORDER'] ?? 'order_new_owner').trim(),
  whatsappTemplateCustomerConfirm:
    (process.env['WHATSAPP_TEMPLATE_CUSTOMER_CONFIRM'] ?? 'order_confirmation_customer').trim(),
  whatsappTemplateCustomerStatus:
    (process.env['WHATSAPP_TEMPLATE_CUSTOMER_STATUS'] ?? 'order_status_update_customer').trim(),
  // Self-hosted Evolution Go (WHATSAPP_MODE=evolution)
  evolutionApiUrl: (process.env['EVOLUTION_API_URL'] ?? '').trim().replace(/\/+$/, ''),
  evolutionApiKey: (process.env['EVOLUTION_API_KEY'] ?? '').trim(),
  evolutionInstance: (process.env['EVOLUTION_INSTANCE'] ?? 'adn-supermarket').trim(),
  evolutionInstanceToken: (process.env['EVOLUTION_INSTANCE_TOKEN'] ?? '').trim(),
};

let warnedLiveRazorpayKey = false;
export function isRazorpayConfigured(): boolean {
  // Safety: never take real money from a dev/test environment.
  if (!env.isProd && env.razorpayKeyId.startsWith('rzp_live_')) {
    if (!warnedLiveRazorpayKey) {
      warnedLiveRazorpayKey = true;
      console.warn(
        '[razorpay] LIVE key (rzp_live_...) detected while NODE_ENV is not "production". Online payments are DISABLED. Use Test Mode keys (rzp_test_...) for development.',
      );
    }
    return false;
  }
  return Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

export function isEvolutionMode(): boolean {
  return env.whatsappMode === 'evolution';
}

export function isEvolutionConfigured(): boolean {
  // Sending needs the instance token; it can be looked up via the global key + instance name.
  return Boolean(
    env.evolutionApiUrl &&
      (env.evolutionInstanceToken || (env.evolutionApiKey && env.evolutionInstance)),
  );
}

export function isWhatsAppLiveConfigured(): boolean {
  if (env.whatsappMode === 'mock') return false;
  if (isEvolutionMode()) return isEvolutionConfigured();
  return Boolean(env.whatsappPhoneNumberId && env.whatsappAccessToken);
}
