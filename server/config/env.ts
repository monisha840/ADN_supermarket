export const env = {
  nodeEnv: process.env['NODE_ENV'] ?? 'development',
  isProd: process.env['NODE_ENV'] === 'production',
  port: Number(process.env['PORT'] ?? 3000),
  appUrl: process.env['APP_URL'] ?? 'http://localhost:3000',
  allowedOrigins: (process.env['ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  seedAdminEmail: (process.env['SEED_ADMIN_EMAIL'] ?? '').trim().toLowerCase(),
  seedAdminPassword: process.env['SEED_ADMIN_PASSWORD'] ?? '',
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
};

export function isRazorpayConfigured(): boolean {
  return Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

export function isWhatsAppLiveConfigured(): boolean {
  return (
    env.whatsappMode !== 'mock' &&
    Boolean(env.whatsappPhoneNumberId && env.whatsappAccessToken)
  );
}
