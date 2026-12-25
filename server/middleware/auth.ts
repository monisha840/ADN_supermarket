import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { roles, sessions, userRoles, users } from '../../src/db/schema.ts';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { env } from '../config/env.ts';
import { sha256Hex } from '../utils/crypto.ts';
import { ROLE_CODES, type RoleCode } from '../../shared/constants.ts';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  authProvider: string;
  roles: RoleCode[];
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  sessionTokenHash?: string;
}

async function fetchUserRoles(userId: string): Promise<RoleCode[]> {
  const rows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));
  return rows.map((r) => r.code as RoleCode);
}

export async function ensureRoleExists(code: RoleCode, name: string, description: string) {
  const [role] = await db
    .insert(roles)
    .values({ code, name, description })
    .onConflictDoUpdate({ target: roles.code, set: { name } })
    .returning();
  return role;
}

export async function assignRole(userId: string, code: RoleCode) {
  const labelMap: Record<RoleCode, string> = {
    CUSTOMER: 'Customer',
    OWNER_ADMIN: 'Owner Admin',
    STAFF_MANAGER: 'Staff Manager',
  };
  const role = await ensureRoleExists(code, labelMap[code], `${labelMap[code]} role`);
  await db
    .insert(userRoles)
    .values({ userId, roleId: role.id })
    .onConflictDoNothing();
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  fullName?: string;
}): Promise<AuthenticatedUser> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName = (params.fullName?.trim() || normalizedEmail.split('@')[0] || 'Customer').slice(0, 120);

  // Check if user exists by externalAuthUid or email
  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.externalAuthUid, params.uid))
    .limit(1);

  let userRow = existingByUid[0];

  if (!userRow) {
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail[0]) {
      const [updated] = await db
        .update(users)
        .set({
          externalAuthUid: params.uid,
          authProvider: existingByEmail[0].authProvider === 'local' ? 'local+firebase' : 'firebase',
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      userRow = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          fullName: displayName,
          authProvider: 'firebase',
          externalAuthUid: params.uid,
          lastLoginAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { externalAuthUid: params.uid, lastLoginAt: new Date(), updatedAt: new Date() },
        })
        .returning();
      userRow = created;
    }
  } else {
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userRow.id));
  }

  await assignRole(userRow.id, ROLE_CODES.CUSTOMER);

  if (env.seedAdminEmail && normalizedEmail === env.seedAdminEmail) {
    await assignRole(userRow.id, ROLE_CODES.OWNER_ADMIN);
  }

  const assignedRoles = await fetchUserRoles(userRow.id);
  return {
    id: userRow.id,
    email: userRow.email,
    fullName: userRow.fullName,
    phone: userRow.phone,
    authProvider: userRow.authProvider,
    roles: assignedRoles,
  };
}

async function resolveBearerToken(token: string): Promise<{ user: AuthenticatedUser; sessionTokenHash?: string } | null> {
  // 1. Try custom DB-backed session token first (opaque base64url strings, not 3-segment JWTs)
  if (token.split('.').length !== 3) {
    const tokenHash = sha256Hex(token);
    const rows = await db
      .select({
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        authProvider: users.authProvider,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!rows[0] || !rows[0].isActive) return null;
    const assignedRoles = await fetchUserRoles(rows[0].userId);
    return {
      sessionTokenHash: tokenHash,
      user: {
        id: rows[0].userId,
        email: rows[0].email,
        fullName: rows[0].fullName,
        phone: rows[0].phone,
        authProvider: rows[0].authProvider,
        roles: assignedRoles,
      },
    };
  }

  // 2. Otherwise verify Firebase ID Token cryptographically
  const decoded = await adminAuth.verifyIdToken(token);
  if (!decoded.email) return null;
  const user = await upsertFirebaseUser({
    uid: decoded.uid,
    email: decoded.email,
    fullName: typeof decoded.name === 'string' ? decoded.name : undefined,
  });
  return { user };
}

// Email/password sessions are also kept in an HttpOnly cookie so they survive page reloads
// without exposing the token to page scripts (it is never put in localStorage).
export const SESSION_COOKIE = 'ym_session';

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.isProd || Boolean(process.env['VERCEL']),
    path: '/api',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: env.isProd || Boolean(process.env['VERCEL']), path: '/api' });
}

function readSessionCookie(req: Request): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim()) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

// Bearer header wins (Firebase ID tokens, in-memory session tokens); otherwise fall back to the session cookie.
function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) return token;
  }
  return readSessionCookie(req);
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const resolved = await resolveBearerToken(token);
    if (resolved) {
      req.user = resolved.user;
      req.sessionTokenHash = resolved.sessionTokenHash;
    }
  } catch {
    // Ignore invalid optional token on public routes
  }
  next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please sign in to continue.' } });
    return;
  }
  try {
    const resolved = await resolveBearerToken(token);
    if (!resolved) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Your session has expired. Please sign in again.' } });
      return;
    }
    req.user = resolved.user;
    req.sessionTokenHash = resolved.sessionTokenHash;
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired authentication token.' } });
  }
}

export function requireRole(allowed: RoleCode[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please sign in to continue.' } });
      return;
    }
    const ok = req.user.roles.some((r) => allowed.includes(r));
    if (!ok) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'You do not have permission to access this resource.' },
      });
      return;
    }
    next();
  };
}
