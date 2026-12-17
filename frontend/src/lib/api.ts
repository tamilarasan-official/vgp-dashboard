import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

/** Backend base URL (server side only; in Docker this is the internal service address). */
export const API_URL = process.env.API_URL ?? 'http://localhost:4000/api';
export const SESSION_COOKIE = 'vgp_session';

export type Me = { id: number; email: string; name: string; role: string; roleName: string; permissions: string[]; isOwner: boolean };

/** Does the user have this permission? (The owner has every permission.) */
export const can = (me: Me | null, perm: string) => !!me && (me.isOwner || me.permissions.includes(perm));

/** The visitor's address as seen by the proxy (last entry), for the activity log and login limits. */
export async function clientIpHeader(): Promise<Record<string, string>> {
  const h = await headers();
  const ip = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',').pop()?.trim();
  return ip ? { 'x-client-ip': ip } : {};
}

export async function authHeader(): Promise<Record<string, string>> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return { ...(await clientIpHeader()), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** Store the session token (after sign-in or a password change). */
export async function setSession(token: string, expiresAt?: string) {
  const proto = (await headers()).get('x-forwarded-proto');
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: proto === 'https' || (process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false'),
    path: '/',
    expires: expiresAt ? new Date(expiresAt) : undefined,
  });
}

/** GET from the backend with the user's session. Redirects to /login when the session is missing or expired. */
export async function apiGet<T>(path: string): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: 'no-store', headers: await authHeader() });
  } catch {
    return null;
  }
  if (res.status === 401) redirect('/login');
  return res.ok ? ((await res.json()) as T) : null;
}

export async function apiSend<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T | { message?: string } }> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    cache: 'no-store',
    headers: { ...(await authHeader()), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) redirect('/login');
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** The signed-in user. Cached per request, so the layout and the page share one call. */
export const getMe = cache(async (): Promise<Me | null> => apiGet<Me>('/auth/me'));

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('en-IN');

export const fmtINR = (v: number) => inr.format(v);
/** Compact rupees: ₹4.2 Cr, ₹38.6 L, ₹12.4 K, ₹950. */
export const fmtINRShort = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`;
  if (a >= 1e3) return `₹${(v / 1e3).toFixed(1)} K`;
  return `₹${Math.round(v)}`;
};
/** Percent change vs previous value, or null when there is nothing to compare. */
export const pctChange = (cur: number, prev: number) => (prev > 0 ? (cur - prev) / prev : null);
export const fmtInt = (v: number) => int.format(v);
export const fmtDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'never';
export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '–';
