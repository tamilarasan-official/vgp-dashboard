'use server';

import { revalidatePath } from 'next/cache';
import { apiSend, setSession } from '@/lib/api';

export type AccountState = { ok: boolean; message: string; qr?: string; secret?: string; codes?: string[] } | null;
const err = (d: unknown, fallback: string): AccountState => ({ ok: false, message: (d as { message?: string })?.message ?? fallback });

export async function changePassword(_: AccountState, f: FormData): Promise<AccountState> {
  if (f.get('next') !== f.get('again')) return { ok: false, message: 'The two new passwords are not the same' };
  const res = await apiSend<{ token: string; expiresAt: string }>('POST', '/auth/password', { current: f.get('current'), next: f.get('next') });
  if (!res.ok) return err(res.data, 'Could not change the password');
  const d = res.data as { token: string; expiresAt: string };
  await setSession(d.token, d.expiresAt);
  return { ok: true, message: 'Password changed. Your other devices have been signed out.' };
}

export async function twoStep(prev: AccountState, f: FormData): Promise<AccountState> {
  const what = f.get('do');
  if (what === 'setup') {
    const res = await apiSend<{ secret: string; qr: string }>('POST', '/auth/2fa/setup', { password: f.get('password') });
    if (!res.ok) return err(res.data, 'Could not start the set-up');
    const d = res.data as { secret: string; qr: string };
    return { ok: true, message: '', secret: d.secret, qr: `data:image/svg+xml;base64,${Buffer.from(d.qr).toString('base64')}` };
  }
  if (what === 'enable') {
    const res = await apiSend<{ recoveryCodes: string[] }>('POST', '/auth/2fa/enable', { code: f.get('code') });
    if (!res.ok) return { ...err(res.data, 'Could not switch it on')!, qr: prev?.qr, secret: prev?.secret };
    return { ok: true, message: 'Two-step login is on.', codes: (res.data as { recoveryCodes: string[] }).recoveryCodes };
  }
  const res = await apiSend('POST', '/auth/2fa/disable', { password: f.get('password') });
  if (!res.ok) return err(res.data, 'Could not switch it off');
  revalidatePath('/account');
  return { ok: true, message: 'Two-step login is off.' };
}
