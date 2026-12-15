import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { SetMetadata } from '@nestjs/common';

import { Permission } from './permissions';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  /** Session version: must match the user's current one (raised on password change). */
  sv?: number;
}

/** The logged-in user as seen by controllers (role and permissions are read fresh on every request). */
export interface RequestUser extends SessionUser {
  role: string;
  roleName: string;
  permissions: string[];
  isOwner: boolean;
}

export const IS_PUBLIC = 'isPublic';
export const PERMS_KEY = 'perms';
/** Route needs no login (it is protected another way, e.g. agent token or admin key). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Route needs at least one of these permissions (the owner always passes). */
export const Perm = (...perms: Permission[]) => SetMetadata(PERMS_KEY, perms);

export const can = (u: RequestUser, perm: string) => u.isOwner || u.permissions.includes(perm);

// ---- passwords: scrypt, stored as scrypt$<salt>$<hash> ----
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 64).toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

// ---- session tokens: base64url(payload).base64url(HMAC-SHA256) ----
const SESSION_HOURS = Number(process.env.SESSION_HOURS ?? 12);

function secret(): string {
  const s = process.env.SESSION_SECRET ?? '';
  if (s.length < 32) throw new Error('SESSION_SECRET must be set (32+ characters)');
  return s;
}

export function signSession(user: SessionUser): { token: string; expiresAt: Date } {
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  const payload = Buffer.from(JSON.stringify({ id: user.id, email: user.email, name: user.name, sv: user.sv ?? 0, exp })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp) };
}

export function verifySession(token: string): (SessionUser & { exp: number }) | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret()).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return !data.purpose && typeof data.exp === 'number' && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

// ---- two-step login: short-lived proof that the password was right (not a session) ----
export function signChallenge(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ purpose: '2fa', id: userId, exp: Date.now() + 5 * 60_000 })).toString('base64url');
  return `${payload}.${createHmac('sha256', secret()).update(`2fa:${payload}`).digest('base64url')}`;
}

export function verifyChallenge(token: string): number | null {
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret()).update(`2fa:${payload}`).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return data.purpose === '2fa' && data.exp > Date.now() ? Number(data.id) : null;
}

/** Visitor address, passed on by the frontend (the backend itself is not reachable from outside). */
export const clientIp = (req: { headers: Record<string, unknown> }) => String(req.headers['x-client-ip'] ?? '').slice(0, 60) || undefined;
