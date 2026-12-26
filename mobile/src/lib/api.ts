// API client for the YelloMart backend (same Express API the website uses).
// Auth: opaque session token sent as a Bearer header, stored in the device keystore (SecureStore).
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'ym_session_token';

// EXPO_PUBLIC_API_URL (inlined at bundle time) lets a local debug build talk to a dev server,
// e.g. http://10.0.2.2:3000 from the Android emulator. Release builds use app.json's extra.apiBaseUrl.
export const API_BASE: string = (
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ||
  'https://adn-supermarket.vercel.app'
).replace(/\/+$/, '');

let memoryToken: string | null = null;
let loaded = false;

export async function loadToken(): Promise<string | null> {
  if (loaded) return memoryToken;
  try {
    memoryToken = await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    memoryToken = null;
  }
  loaded = true;
  return memoryToken;
}

export async function setToken(token: string | null): Promise<void> {
  memoryToken = token;
  loaded = true;
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Keystore unavailable: the session still works for this app run.
  }
}

export function getToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;
  constructor(status: number, code: string, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

type ApiOptions = Omit<RequestInit, 'body'> & { body?: unknown; timeoutMs?: number };

/** Calls `${API_BASE}${path}` and returns the `data` field of the JSON envelope. */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, headers: extraHeaders, timeoutMs = 20000, ...rest } = options;
  const headers: Record<string, string> = { Accept: 'application/json', ...(extraHeaders as Record<string, string>) };
  const token = await loadToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...rest, headers, body: payload, signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const aborted = err instanceof Error && err.name === 'AbortError';
    throw new ApiError(0, aborted ? 'TIMEOUT' : 'NETWORK', aborted ? 'The request timed out. Check your connection.' : 'No internet connection. Please try again.');
  }
  clearTimeout(timer);

  const json = (await res.json().catch(() => null)) as { data?: T; error?: { code?: string; message?: string; fieldErrors?: Record<string, string> } } | null;
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? 'REQUEST_FAILED', e?.message ?? `Request failed (${res.status})`, e?.fieldErrors);
  }
  return json?.data as T;
}

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/** Absolute URL for an image path returned by the API (uploads may be relative). */
export function imageUrl(src: string | null | undefined): string | undefined {
  if (!src) return undefined;
  if (/^https?:\/\//.test(src)) return src;
  return `${API_BASE}${src.startsWith('/') ? '' : '/'}${src}`;
}
