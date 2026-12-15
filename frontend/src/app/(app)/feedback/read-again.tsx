'use client';

import { useActionState } from 'react';
import { readReportAgain } from '../admin/actions';

export function ReadAgain({ id }: { id: number }) {
  const [s, action, pending] = useActionState(readReportAgain, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button disabled={pending} className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-subtle disabled:opacity-50">{pending ? 'Reading…' : 'Read again'}</button>
      {s && !s.ok && <span className="text-xs text-rose-600 dark:text-rose-400">{s.message}</span>}
    </form>
  );
}
