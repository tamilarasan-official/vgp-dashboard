'use client';

import { useActionState } from 'react';
import { btn, btn2, input, Note } from '../admin/forms';
import { changePassword, twoStep } from './actions';

const Field = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block text-sm">
    <span className="text-muted">{label}</span>
    <input {...p} required className={`${input} mt-1`} />
  </label>
);

export function PasswordForm() {
  const [s, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="max-w-sm space-y-3">
      <Field label="Current password" name="current" type="password" autoComplete="current-password" />
      <Field label="New password (at least 10 characters)" name="next" type="password" autoComplete="new-password" minLength={10} />
      <Field label="New password again" name="again" type="password" autoComplete="new-password" minLength={10} />
      <button disabled={pending} className={btn}>{pending ? 'Saving…' : 'Change password'}</button>
      <Note s={s} />
    </form>
  );
}

export function TwoStepForm({ on, left }: { on: boolean; left: number }) {
  const [s, action, pending] = useActionState(twoStep, null);
  if (s?.codes) {
    return (
      <div className="text-sm">
        <Note s={{ ok: true, message: s.message }} />
        <p className="mt-3">Save these recovery codes somewhere safe. Each one works once if you lose your phone. They are not shown again.</p>
        <ul className="mt-3 grid max-w-sm grid-cols-2 gap-2 font-mono">
          {s.codes.map((c) => <li key={c} className="select-all rounded-xl border border-line bg-subtle px-3 py-2 text-center">{c}</li>)}
        </ul>
        <a href="/account" className={`${btn2} mt-4 inline-block`}>I have saved them</a>
      </div>
    );
  }
  if (s?.qr) {
    return (
      <form action={action} className="max-w-sm space-y-3 text-sm">
        <input type="hidden" name="do" value="enable" />
        <p>1. Open Google Authenticator, Microsoft Authenticator or a similar app and scan this code.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.qr} alt="QR code for your authenticator app" className="h-48 w-48 rounded-xl border border-line bg-white" />
        <p className="text-xs text-muted">Cannot scan? Type this key: <code className="select-all break-all font-mono text-foreground">{s.secret}</code></p>
        <Field label="2. Enter the 6-digit code from the app" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
        <button disabled={pending} className={btn}>Switch on</button>
        {!s.ok && <Note s={s} />}
      </form>
    );
  }
  return (
    <form action={action} className="max-w-sm space-y-3">
      <input type="hidden" name="do" value={on ? 'disable' : 'setup'} />
      <p className="text-sm text-muted">
        {on ? `Two-step login is on. Recovery codes left: ${left}.` : 'After your password, you also enter a code from an app on your phone. A stolen password alone is then not enough to sign in. Recommended for owners and administrators.'}
      </p>
      <Field label="Your password" name="password" type="password" autoComplete="current-password" />
      <button disabled={pending} className={on ? btn2 : btn}>{on ? 'Switch off' : 'Set up two-step login'}</button>
      <Note s={s} />
    </form>
  );
}
