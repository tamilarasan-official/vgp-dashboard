import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, authHeader } from '@/lib/api';

/** Download the business report (Excel or PDF) through the backend; it contains only what the user may see. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const pass = new URLSearchParams({ from: q.get('from') ?? '', to: q.get('to') ?? '', format: q.get('format') ?? '' });
  const res = await fetch(`${API_URL}/insights/export?${pass}`, { headers: await authHeader(), cache: 'no-store' }).catch(() => null);
  if (!res?.ok) {
    const m = (await res?.json().catch(() => null)) as { message?: string } | null;
    return new NextResponse(m?.message ?? 'The report could not be made. Please try again.', { status: res?.status ?? 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new NextResponse(res.body, {
    headers: {
      'Content-Type': res.headers.get('content-type') ?? 'application/octet-stream',
      'Content-Disposition': res.headers.get('content-disposition') ?? 'attachment',
      'Cache-Control': 'no-store',
    },
  });
}
