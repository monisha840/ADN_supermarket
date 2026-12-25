import crypto from 'node:crypto';
import { env, isEvolutionMode, isWhatsAppLiveConfigured } from '../config/env.ts';

export type WhatsAppAdapterMode = 'META_CLOUD' | 'EVOLUTION' | 'MOCK';

export interface WhatsAppSendRequest {
  toPhone: string;
  templateName: string;
  bodyParameters: string[];
  /** Plain-text body used by providers that do not support Meta templates (Evolution Go). */
  text?: string;
}

export interface WhatsAppSendResult {
  adapterMode: WhatsAppAdapterMode;
  success: boolean;
  mockLogged: boolean;
  httpStatus?: number;
  providerMessageId?: string;
  errorMessage?: string;
}

export function getActiveWhatsAppMode(): WhatsAppAdapterMode {
  if (!isWhatsAppLiveConfigured()) return 'MOCK';
  return isEvolutionMode() ? 'EVOLUTION' : 'META_CLOUD';
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

/**
 * Normalise to digits-with-country-code as Evolution Go / WhatsApp expect (e.g. 919876543210).
 * Bare 10-digit Indian mobiles and 0-prefixed trunk numbers get the 91 country code.
 */
export function normalizeIndianPhone(phone: string): string {
  let digits = normalizePhone(phone);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/** Fallback text when a caller did not supply a prepared message body. */
function fallbackText(req: WhatsAppSendRequest): string {
  const params = req.bodyParameters.filter(Boolean).join(' | ');
  return params ? `${req.templateName.replace(/_/g, ' ')}: ${params}` : req.templateName;
}

export async function sendWhatsAppTemplate(
  req: WhatsAppSendRequest,
): Promise<WhatsAppSendResult> {
  const cleanPhone = isEvolutionMode() ? normalizeIndianPhone(req.toPhone) : normalizePhone(req.toPhone);
  if (!cleanPhone || cleanPhone.length < 10) {
    return {
      adapterMode: getActiveWhatsAppMode(),
      success: false,
      mockLogged: false,
      errorMessage: 'Recipient phone number is missing or invalid.',
    };
  }

  if (!isWhatsAppLiveConfigured()) {
    return {
      adapterMode: 'MOCK',
      success: false, // Never falsely report real delivery in mock mode
      mockLogged: true,
      httpStatus: 200,
      errorMessage: isEvolutionMode()
        ? 'MOCK mode — Evolution Go is not configured (EVOLUTION_API_URL / EVOLUTION_INSTANCE_TOKEN). Message logged only, NOT delivered.'
        : 'MOCK mode — WhatsApp Cloud API credentials are not configured. Message logged only, NOT delivered.',
    };
  }

  if (isEvolutionMode()) {
    return sendEvolutionText(cleanPhone, req.text?.trim() || fallbackText(req));
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(env.whatsappApiVersion)}/${encodeURIComponent(env.whatsappPhoneNumberId)}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.whatsappAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'template',
        template: {
          name: req.templateName,
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: req.bodyParameters.map((text) => ({
                type: 'text',
                text: String(text).slice(0, 120),
              })),
            },
          ],
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        adapterMode: 'META_CLOUD',
        success: false,
        mockLogged: false,
        httpStatus: response.status,
        errorMessage: data.error?.message ?? `WhatsApp API returned HTTP ${response.status}`,
      };
    }

    return {
      adapterMode: 'META_CLOUD',
      success: true,
      mockLogged: false,
      httpStatus: response.status,
      providerMessageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      adapterMode: 'META_CLOUD',
      success: false,
      mockLogged: false,
      errorMessage: err instanceof Error ? err.message : 'Network error calling WhatsApp Cloud API',
    };
  }
}

// ---------------------------------------------------------------------------
// Evolution Go (self-hosted) — https://github.com/EvolutionAPI/evolution-go
// API reference: https://docs.evolutionfoundation.com.br/api-reference/openapi/Evolution-Go/evo-go-instance.yaml
//                https://docs.evolutionfoundation.com.br/api-reference/openapi/Evolution-Go/send-message.yaml
// Auth: every request sends an `apikey` header.
//   - Admin routes (POST /instance/create, GET /instance/all) take GLOBAL_API_KEY.
//   - Instance routes (/instance/connect, /instance/qr, /instance/status, /send/text) take the
//     instance token; the instance is identified by its token alone.
// Responses are `{ "message": "success", "data": ... }`; errors `{ "error": ... }`.
// ---------------------------------------------------------------------------

export class EvolutionError extends Error {
  constructor(
    message: string,
    public httpStatus?: number,
  ) {
    super(message);
  }
}

interface EvolutionEnvelope<T> {
  data?: T;
  message?: string;
  error?: string | { code?: string; message?: string };
}

const EVOLUTION_TIMEOUT_MS = 15_000;
let cachedInstanceToken: string | null = null;

function evolutionErrorMessage(body: EvolutionEnvelope<unknown>, status: number): string {
  if (typeof body.error === 'string') return body.error;
  if (body.error && typeof body.error === 'object' && body.error.message) return body.error.message;
  if (body.message && body.message !== 'success') return body.message;
  return `Evolution Go returned HTTP ${status}`;
}

async function evolutionRequest<T>(
  path: string,
  apiKey: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ status: number; data: T | undefined }> {
  if (!env.evolutionApiUrl) throw new EvolutionError('EVOLUTION_API_URL is not set.');
  if (!apiKey) throw new EvolutionError('Evolution Go API key/token is not configured.');

  let response: Response;
  try {
    response = await fetch(`${env.evolutionApiUrl}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        apikey: apiKey,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(EVOLUTION_TIMEOUT_MS),
    });
  } catch (err) {
    throw new EvolutionError(
      `Cannot reach Evolution Go at ${env.evolutionApiUrl}: ${err instanceof Error ? err.message : 'network error'}`,
    );
  }

  const body = (await response.json().catch(() => ({}))) as EvolutionEnvelope<T>;
  if (!response.ok) {
    throw new EvolutionError(evolutionErrorMessage(body, response.status), response.status);
  }
  return { status: response.status, data: body.data };
}

interface EvolutionInstanceRecord {
  id?: string;
  name?: string;
  token?: string;
  connected?: boolean;
  [key: string]: unknown;
}

async function listEvolutionInstances(): Promise<EvolutionInstanceRecord[]> {
  if (!env.evolutionApiKey) {
    throw new EvolutionError('EVOLUTION_API_KEY (Evolution Go GLOBAL_API_KEY) is required for this action.');
  }
  const { data } = await evolutionRequest<EvolutionInstanceRecord[]>('/instance/all', env.evolutionApiKey);
  return Array.isArray(data) ? data : [];
}

async function findConfiguredInstance(): Promise<EvolutionInstanceRecord | undefined> {
  const all = await listEvolutionInstances();
  return all.find((i) => i.name === env.evolutionInstance);
}

/** Instance token from env, or looked up by instance name using the global key. */
async function resolveInstanceToken(): Promise<string> {
  if (env.evolutionInstanceToken) return env.evolutionInstanceToken;
  if (cachedInstanceToken) return cachedInstanceToken;
  const instance = await findConfiguredInstance();
  if (!instance?.token) {
    throw new EvolutionError(
      `Evolution instance "${env.evolutionInstance}" not found. Create it from the admin WhatsApp panel or set EVOLUTION_INSTANCE_TOKEN.`,
      404,
    );
  }
  cachedInstanceToken = instance.token;
  return instance.token;
}

export interface EvolutionStatus {
  mode: WhatsAppAdapterMode;
  evolutionSelected: boolean;
  configured: boolean;
  apiUrl: string | null;
  instance: string;
  instanceExists: boolean | null;
  connected: boolean;
  loggedIn: boolean;
  /** Linked WhatsApp number in E.164 digits (e.g. 919876543210), when logged in. */
  phone: string | null;
  /** WhatsApp profile name of the linked phone. */
  profileName: string | null;
  error: string | null;
}

/** "919876543210:39@s.whatsapp.net" -> "919876543210" */
function phoneFromJid(jid: unknown): string | null {
  if (typeof jid !== 'string' || !jid) return null;
  const digits = jid.split('@')[0]?.split(':')[0] ?? '';
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

export async function getEvolutionStatus(): Promise<EvolutionStatus> {
  const base: EvolutionStatus = {
    mode: getActiveWhatsAppMode(),
    evolutionSelected: isEvolutionMode(),
    configured: isEvolutionMode() && isWhatsAppLiveConfigured(),
    apiUrl: env.evolutionApiUrl || null,
    instance: env.evolutionInstance,
    instanceExists: null,
    connected: false,
    loggedIn: false,
    phone: null,
    profileName: null,
    error: null,
  };
  if (!env.evolutionApiUrl) {
    return { ...base, error: 'EVOLUTION_API_URL is not set.' };
  }
  try {
    const token = await resolveInstanceToken();
    const { data } = await evolutionRequest<Record<string, unknown>>('/instance/status', token);
    const loggedIn = Boolean(data?.['LoggedIn'] ?? data?.['loggedIn']);
    let phone: string | null = null;
    if (loggedIn && env.evolutionApiKey) {
      // The instance record carries the linked device JID; a lookup failure must not hide the status.
      phone = phoneFromJid((await findConfiguredInstance().catch(() => undefined))?.['jid']);
    }
    const name = data?.['Name'] ?? data?.['name'];
    return {
      ...base,
      instanceExists: true,
      connected: Boolean(data?.['Connected'] ?? data?.['connected']),
      loggedIn,
      phone,
      profileName: loggedIn && typeof name === 'string' && name.trim() ? name.trim() : null,
    };
  } catch (err) {
    const e = err as EvolutionError;
    if (e.httpStatus === 401 || e.httpStatus === 404) cachedInstanceToken = null;
    return {
      ...base,
      instanceExists: e.httpStatus === 404 ? false : null,
      error: e.message,
    };
  }
}

/** Creates the instance if missing (needs global key), then starts the WhatsApp connection. */
export async function connectEvolutionInstance(): Promise<{ created: boolean }> {
  let created = false;
  let token = env.evolutionInstanceToken;

  if (env.evolutionApiKey) {
    const existing = await findConfiguredInstance();
    if (!existing) {
      token = token || crypto.randomUUID();
      await evolutionRequest('/instance/create', env.evolutionApiKey, {
        method: 'POST',
        body: { name: env.evolutionInstance, token },
      });
      created = true;
    } else if (!token) {
      token = existing.token ?? '';
    }
  }
  if (!token) {
    throw new EvolutionError('Set EVOLUTION_INSTANCE_TOKEN, or EVOLUTION_API_KEY so the instance can be created/looked up.');
  }
  cachedInstanceToken = env.evolutionInstanceToken ? null : token;

  await evolutionRequest('/instance/connect', token, {
    method: 'POST',
    body: { subscribe: [], webhookUrl: '' },
  });
  return { created };
}

export async function getEvolutionQr(): Promise<{ qrImage: string | null; code: string | null }> {
  const token = await resolveInstanceToken();
  const { data } = await evolutionRequest<Record<string, unknown> | string>('/instance/qr', token);
  if (typeof data === 'string') {
    return { qrImage: data.startsWith('data:image') ? data : null, code: data.startsWith('data:image') ? null : data };
  }
  const raw = (data?.['Qrcode'] ?? data?.['qrcode'] ?? data?.['qrCode'] ?? null) as string | null;
  const code = (data?.['Code'] ?? data?.['code'] ?? null) as string | null;
  let qrImage: string | null = null;
  if (raw) qrImage = raw.startsWith('data:image') ? raw : `data:image/png;base64,${raw}`;
  return { qrImage, code };
}

export async function sendEvolutionText(phoneDigits: string, text: string): Promise<WhatsAppSendResult> {
  try {
    const token = await resolveInstanceToken();
    const { status, data } = await evolutionRequest<{ Info?: { ID?: string }; ID?: string }>(
      '/send/text',
      token,
      { method: 'POST', body: { number: phoneDigits, text } },
    );
    return {
      adapterMode: 'EVOLUTION',
      success: true,
      mockLogged: false,
      httpStatus: status,
      providerMessageId: data?.Info?.ID ?? data?.ID,
    };
  } catch (err) {
    const e = err as EvolutionError;
    if (e.httpStatus === 401) cachedInstanceToken = null;
    return {
      adapterMode: 'EVOLUTION',
      success: false,
      mockLogged: false,
      httpStatus: e.httpStatus,
      errorMessage: e.message || 'Evolution Go send failed',
    };
  }
}
