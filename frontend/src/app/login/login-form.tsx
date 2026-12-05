'use client';

import { useActionState } from 'react';
import { login, type LoginState } from './actions';

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm">
        <span className="pl-1 text-muted">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="mt-1.5 h-12 w-full rounded-full border border-line bg-background px-5 outline-none transition placeholder:text-muted/60 focus:border-accent"
        />
      </label>
      <label className="block text-sm">
        <span className="pl-1 text-muted">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1.5 h-12 w-full rounded-full border border-line bg-background px-5 outline-none transition placeholder:text-muted/60 focus:border-accent"
        />
      </label>
      {state.error && <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 h-12 w-full rounded-full bg-foreground font-semibold text-background transition hover:opacity-90 disabled:opacity-60"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
