import { NextResponse } from 'next/server';
import { apiGet } from '@/lib/api';

const go = (to: string) => new NextResponse(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });

/** "Connect Google": get the consent URL from the backend and send the user to Google. */
export async function GET() {
  const r = await apiGet<{ url: string; state: string }>('/gbp/auth-url');
  if (!r) return go('/reviews?gbp=error&msg=' + encodeURIComponent('Only the owner can connect Google, or the GOOGLE_BUSINESS_* settings are missing.'));
  const res = go(r.url);
  res.cookies.set('gbp_state', r.state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/google-business', maxAge: 900 });
  return res;
}
