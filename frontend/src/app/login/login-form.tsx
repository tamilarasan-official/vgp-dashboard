'use client';

import { useActionState } from 'react';
import { login, type LoginState } from './actions';

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form key={state.challenge ? 'code' : 'password'} action={action} className="space-y-4">
      {state.challenge ? (
        <label className="block text-sm">
          <span className="pl-1 text-muted">Code from your authenticator app, or a recovery code</span>
          <input type="hidden" name="challenge" value={state.challenge} />
          <input name="code" autoComplete="one-time-code" autoFocus required maxLength={12} className="mt-1.5 h-12 w-full rounded-full border border-line bg-background px-5 text-lg tracking-widest outline-none transition focus:border-accent" />
        </label>
      ) : (
        <>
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
        </>
      )}
      {state.error && <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 h-12 w-full rounded-full bg-foreground font-semibold text-background transition hover:opacity-90 disabled:opacity-60"
      >
        {pending ? 'Signing in…' : state.challenge ? 'Continue' : 'Sign in'}
      </button>
      {state.challenge && (
        <a href="/login" className="block text-center text-sm text-muted hover:text-foreground">
          Back to sign in
        </a>
      )}
    </form>
  );
}
