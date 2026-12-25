import { firebaseAuth } from './firebase.ts';

// Hold custom email/password session token strictly in memory (never localStorage)
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

async function getBearerToken(): Promise<string | null> {
  if (memorySessionToken) return memorySessionToken;
  await firebaseAuth.authStateReady();
  const fbUser = firebaseAuth.currentUser;
  if (fbUser) {
    return fbUser.getIdToken();
  }
  return null;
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

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { requireAuth?: boolean } = {},
): Promise<T> {
  // requireAuth is kept for call-site readability; without a bearer token the server still
  // authenticates via the HttpOnly session cookie, or answers 401 itself.
  const { requireAuth: _requireAuth = false, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);

  const token = await getBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (typeof body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...rest, headers, body });
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const err = json?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.message ?? `Request failed (${res.status})`,
      err?.fieldErrors,
    );
  }

  return json?.data as T;
}

export async function downloadAuthenticatedFile(path: string, filename: string): Promise<void> {
  const token = await getBearerToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(path, { headers });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new Error(json?.error?.message ?? 'Failed to download file.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
