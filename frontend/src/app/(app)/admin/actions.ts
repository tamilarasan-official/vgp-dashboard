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

export async function reset2fa(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend('POST', `/admin/users/${f.get('id')}/reset-2fa`, {});
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not change two-step login') };
  revalidatePath('/admin/users');
  return { ok: true, message: 'Two-step login removed. They can sign in with their password and set it up again.' };
}

// ---------- alerts & mail ----------
export async function saveAlertSettings(_: ActionResult, f: FormData): Promise<ActionResult> {
  const n = (k: string) => Number(f.get(k));
  const enabled = Object.fromEntries(String(f.get('topics')).split(',').map((t) => [t, f.get(`on_${t}`) === 'on']));
  const watched = String(f.get('watched')).split(',');
  const res = await apiSend('PUT', '/alerts/settings', {
    enabled,
    mutedSources: watched.filter((w) => f.get(`watch_${w}`) !== 'on'),
    dailyHour: n('dailyHour'), weeklyDay: n('weeklyDay'), weeklyHour: n('weeklyHour'),
    salesDropPct: n('salesDropPct'), repeatCount: n('repeatCount'), noDataDays: n('noDataDays'), reminderHours: n('reminderHours'),
  });
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not save') };
  revalidatePath('/admin/notifications');
  return { ok: true, message: 'Saved' };
}

export async function addRecipient(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend('POST', '/alerts/recipients', { email: f.get('email'), name: f.get('name'), topics: f.getAll('topic').map(String) });
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not add this person') };
  revalidatePath('/admin/notifications');
  return { ok: true, message: `Added ${f.get('email')}` };
}

/** One form per person: the pressed button says what to do. */
export async function changeRecipient(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = f.get('id');
  const what = String(f.get('do'));
  const res =
    what === 'remove' ? await apiSend('DELETE', `/alerts/recipients/${id}`)
    : what === 'test' ? await apiSend('POST', `/alerts/recipients/${id}/test`)
    : what === 'pause' || what === 'resume' ? await apiSend('PATCH', `/alerts/recipients/${id}`, { active: what === 'resume' })
    : what === 'save' ? await apiSend('PATCH', `/alerts/recipients/${id}`, { topics: f.getAll('topic').map(String) })
    : null;
  if (!res) return { ok: false, message: 'Please try again' };
  revalidatePath('/admin/notifications');
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not save') };
  return { ok: true, message: what === 'test' ? 'Test mail sent. Check the inbox and the spam folder.' : 'Saved' };
}

// ---------- targets & weekly note ----------
export async function saveTargets(_: ActionResult, f: FormData): Promise<ActionResult> {
  const body: Record<string, number> = {};
  for (const [k, v] of f.entries()) if (k.startsWith('t_')) body[k.slice(2)] = Number(String(v).replace(/[₹,\s]/g, '')) || 0;
  const res = await apiSend('PUT', `/insights/targets/${f.get('month')}`, body);
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not save') };
  revalidatePath('/insights');
  return { ok: true, message: 'Targets saved' };
}

export async function writeWeekly(): Promise<ActionResult> {
  const res = await apiSend('POST', '/insights/weekly');
  if (!res.ok) return { ok: false, message: msg(res.data, 'Could not write the note') };
  revalidatePath('/insights');
  return { ok: true, message: 'Done' };
}

export async function readReportAgain(_: ActionResult, f: FormData): Promise<ActionResult> {
  const res = await apiSend<{ ok: boolean; message: string }>('POST', `/insights/issues/${f.get('id')}/read`);
  revalidatePath('/feedback');
  const d = res.data as { ok?: boolean; message?: string };
  return { ok: res.ok && !!d.ok, message: d.message ?? 'Could not read the report' };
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
