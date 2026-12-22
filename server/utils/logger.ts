const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'token',
  'authorization',
  'secret',
  'accesstoken',
  'access_token',
  'signature',
  'razorpay_signature',
]);

function redact(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redact(v);
    }
  }
  return out;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.log(JSON.stringify({ level: 'info', time: new Date().toISOString(), message, ...(meta ? { meta: redact(meta) } : {}) }));
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(JSON.stringify({ level: 'warn', time: new Date().toISOString(), message, ...(meta ? { meta: redact(meta) } : {}) }));
  },
  error(message: string, err?: unknown, meta?: Record<string, unknown>) {
    const errorMsg = err instanceof Error ? err.message : err ? String(err) : undefined;
    console.error(
      JSON.stringify({
        level: 'error',
        time: new Date().toISOString(),
        message,
        ...(errorMsg ? { error: errorMsg } : {}),
        ...(meta ? { meta: redact(meta) } : {}),
      }),
    );
  },
};
