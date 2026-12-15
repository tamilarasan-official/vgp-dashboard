'use server';

import { redirect } from 'next/navigation';
import { API_URL, clientIpHeader, setSession } from '@/lib/api';

export type LoginState = { error?: string; challenge?: string };

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const challenge = String(form.get('challenge') ?? '');
  const code = String(form.get('code') ?? '').trim();
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (challenge ? !code : !email || !password) return challenge ? { challenge, error: 'Enter the code.' } : { error: 'Enter your email and password.' };

  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login${challenge ? '/code' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await clientIpHeader()) },
      body: JSON.stringify(challenge ? { challenge, code } : { email, password }),
      cache: 'no-store',
    });
  } catch (e) {
    console.error(`Login: backend not reachable at ${API_URL}:`, (e as Error).cause ?? (e as Error).message);
    return { error: 'Server is not reachable. Please try again.' };
  }
  const data = (await res.json().catch(() => ({}))) as { token?: string; challenge?: string; expiresAt?: string; message?: string };
  if (res.ok && data.challenge) return { challenge: data.challenge };
  // An expired second step starts again from the password.
  if (!res.ok || !data.token) return { error: data.message ?? 'Wrong email or password.', challenge: challenge && data.message !== 'Please sign in again' ? challenge : undefined };

  await setSession(data.token, data.expiresAt);
  redirect('/');
}
