import { NextRequest, NextResponse } from 'next/server';
import { apiSend } from '@/lib/api';

const go = (to: string) => new NextResponse(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });
const fail = (msg: string) => go(`/reviews?gbp=error&msg=${encodeURIComponent(msg)}`);

/** Google sends the user back here after the consent screen (the redirect URI set in Google Cloud). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get('error')) return fail(q.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : `Google returned: ${q.get('error')}`);
  const code = q.get('code');
  const state = q.get('state');
  if (!code || !state || state !== req.cookies.get('gbp_state')?.value) return fail('The sign-in link expired. Please click Connect Google again.');
  const r = await apiSend<{ connected: boolean }>('POST', '/gbp/connect', { code, state });
  const res = r.ok ? go('/reviews?gbp=connected') : fail((r.data as { message?: string }).message ?? `Connect failed (${r.status})`);
  res.cookies.set('gbp_state', '', { path: '/google-business', maxAge: 0 });
  return res;
}
