'use client';

import { useActionState } from 'react';
import { saveTargets, writeWeekly } from '../admin/actions';
import { btn, btn2, input, Note } from '../admin/forms';

export function WriteNow({ again }: { again: boolean }) {
  const [s, action, pending] = useActionState(writeWeekly, null);
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      {s && !s.ok && <span className="text-xs text-rose-600 dark:text-rose-400">{s.message}</span>}
      <button disabled={pending} className={btn2}>{pending ? 'Writing… about a minute' : again ? 'Write for the last 7 days' : 'Write the first note'}</button>
    </form>
  );
}

export function TargetForm({ month, lines }: { month: string; lines: { key: string; label: string; target: number | null }[] }) {
  const [s, action, pending] = useActionState(saveTargets, null);
  return (
    <details className="mt-4 rounded-2xl border border-line bg-subtle px-4 py-3" open={!lines.some((l) => l.target)}>
      <summary className="cursor-pointer text-sm font-medium">Set targets for this month</summary>
      <form action={action} className="mt-3">
        <input type="hidden" name="month" value={month} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {lines.map((l) => (
            <label key={l.key} className="text-xs text-muted">
              {l.label} (₹)
              <input name={`t_${l.key}`} inputMode="numeric" pattern="[0-9,₹ ]*" defaultValue={l.target ? l.target.toLocaleString('en-IN') : ''} placeholder="No target" className={`${input} mt-1 text-foreground`} />
            </label>
          ))}
        </div>
        <button disabled={pending} className={`${btn} mt-3`}>Save targets</button>
        <Note s={s} />
      </form>
    </details>
  );
}
