import { NextResponse } from 'next/server';
import { API_URL, authHeader } from '@/lib/api';

const none = { unread: 0, items: [] };

/** Notifications for the bell (polled by the browser). */
export async function GET() {
  const res = await fetch(`${API_URL}/notifications`, { headers: await authHeader(), cache: 'no-store' }).catch(() => null);
  return NextResponse.json(res?.ok ? await res.json() : none, { headers: { 'Cache-Control': 'no-store' } });
}

/** Mark all as read. */
export async function POST() {
  const res = await fetch(`${API_URL}/notifications/read`, { method: 'POST', headers: await authHeader(), cache: 'no-store' }).catch(() => null);
  return NextResponse.json({ ok: !!res?.ok });
}
