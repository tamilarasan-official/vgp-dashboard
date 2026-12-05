'use server';

import { revalidatePath } from 'next/cache';
import { apiSend } from '@/lib/api';

export type ActionResult = { ok: boolean; message: string; password?: string } | null;

const msg = (d: unknown, fallback: string) => {
  const m = (d as { message?: string | string[] })?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

// ---------- users ----------
export async function createUser(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend<{ password?: string }>('POST', '/admin/users', {
    name: f.get('name'),
    email: f.get('email'),
    role: f.get('role'),
    password: String(f.get('password') ?? '') || undefined,
  });
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not create user') };
  revalidatePath('/admin/users');
  const pw = (res.data as { password?: string }).password;
  return { ok: true, message: `User created: ${f.get('email')}`, password: pw };
}

export async function updateUser(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = f.get('id');
  const body: Record<string, unknown> = {};
  if (f.get('role')) body.role = f.get('role');
  if (f.get('active')) body.active = f.get('active') === 'true';
  const res = await apiSend('PUT', `/admin/users/${id}`, body);
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not update user') };
  revalidatePath('/admin/users');
  return { ok: true, message: 'Saved' };
}

export async function resetPassword(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend<{ password?: string }>('POST', `/admin/users/${f.get('id')}/reset-password`, {});
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not reset password') };
  return { ok: true, message: 'New password (shown once):', password: (res.data as { password?: string }).password };
}

// ---------- roles ----------
export async function saveRole(_: ActionResult, f: FormData): Promise<ActionResult> {
  const code = String(f.get('code') ?? '');
  const body = { name: f.get('name'), description: f.get('description') ?? '', permissions: f.getAll('perm').map(String) };
  const res = code ? await apiSend('PUT', `/admin/roles/${code}`, body) : await apiSend('POST', '/admin/roles', body);
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not save role') };
  revalidatePath('/admin/roles');
  revalidatePath('/admin/users');
  return { ok: true, message: code ? 'Role saved' : 'Role created' };
}

export async function deleteRole(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend('DELETE', `/admin/roles/${f.get('code')}`);
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not delete role') };
  revalidatePath('/admin/roles');
  return { ok: true, message: 'Role deleted' };
}

// ---------- data sources ----------
export async function mapOutlet(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend('PUT', `/petpooja/outlets/${f.get('restId')}`, { propertyCode: String(f.get('propertyCode') ?? '') || null });
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not save') };
  revalidatePath('/admin/sources');
  revalidatePath('/fnb');
  revalidatePath('/');
  return { ok: true, message: 'Saved' };
}
