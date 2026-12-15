'use client';

import { useActionState } from 'react';
import { addRecipient, changeRecipient, saveAlertSettings } from '../actions';
import { btn, btn2, input, Note } from '../forms';

export type Topic = { key: string; label: string; hint: string };
export type Recipient = { id: number; email: string; name: string | null; active: boolean; topics: string[] };
export type Settings = { enabled: Record<string, boolean>; mutedSources: string[]; noDataDays: number; reminderHours: number; dailyHour: number; weeklyDay: number; weeklyHour: number; salesDropPct: number; repeatCount: number };

const hour = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const small = 'rounded-xl border border-line bg-background px-2.5 py-1.5 text-sm outline-none focus:border-accent';

const Topics = ({ topics, on }: { topics: Topic[]; on: string[] }) => (
  <div className="flex flex-wrap gap-x-5 gap-y-1.5">
    {topics.map((t) => (
      <label key={t.key} title={t.hint} className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" name="topic" value={t.key} defaultChecked={on.includes(t.key)} className="accent-[var(--accent)]" />
        {t.label}
      </label>
    ))}
  </div>
);

export function AddRecipient({ topics }: { topics: Topic[] }) {
  const [s, action, pending] = useActionState(addRecipient, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto]">
        <input name="name" placeholder="Name" aria-label="Name" maxLength={80} className={input} />
        <input name="email" type="email" placeholder="Email" aria-label="Email" required className={input} />
        <button disabled={pending} className={btn}>Add person</button>
      </div>
      <Topics topics={topics} on={topics.map((t) => t.key)} />
      <Note s={s} />
    </form>
  );
}

export function RecipientRow({ r, topics, canTest }: { r: Recipient; topics: Topic[]; canTest: boolean }) {
  const [s, action, pending] = useActionState(changeRecipient, null);
  // Each button says what it does; the browser does not reliably send the pressed button's own value.
  const run = (what: string) => (f: FormData) => {
    f.set('do', what);
    action(f);
  };
  return (
    <form action={run('save')} className="border-t border-line py-4 first:border-0 first:pt-0">
      <input type="hidden" name="id" value={r.id} />
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="mr-auto min-w-0">
          <span className="font-medium">{r.name ?? r.email}</span>
          {r.name && <span className="ml-2 break-all text-sm text-muted">{r.email}</span>}
          {!r.active && <span className="ml-2 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">Paused</span>}
        </div>
        <button formAction={run('save')} disabled={pending} className={btn2}>Save</button>
        <button formAction={run('test')} disabled={pending || !canTest} title={canTest ? '' : 'Mail is not set up yet'} className={btn2}>Send test</button>
        <button formAction={run(r.active ? 'pause' : 'resume')} disabled={pending} className={btn2}>{r.active ? 'Pause' : 'Resume'}</button>
        <button formAction={run('remove')} disabled={pending} className={`${btn2} text-rose-600 dark:text-rose-400`}>Remove</button>
      </div>
      <Topics key={r.topics.join()} topics={topics} on={r.topics} />
      <Note s={s} />
    </form>
  );
}

export function SettingsForm({ s, topics, watchable }: { s: Settings; topics: Topic[]; watchable: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveAlertSettings, null);
  const num = (name: keyof Settings, min: number, max: number) => <input name={name} type="number" min={min} max={max} defaultValue={s[name] as number} required aria-label={name} className={`${small} w-20`} />;
  const hours = (name: 'dailyHour' | 'weeklyHour') => (
    <select name={name} defaultValue={s[name]} aria-label="Time" className={small}>
      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}
    </select>
  );
  const extra: Record<string, React.ReactNode> = {
    sync: <>Also warn when no new data arrives for {num('noDataDays', 1, 14)} days. Remind every {num('reminderHours', 1, 168)} hours while it is down.</>,
    daily: <>Every day at {hours('dailyHour')}</>,
    weekly: <>Every <select name="weeklyDay" defaultValue={s.weeklyDay} aria-label="Day" className={small}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select> at {hours('weeklyHour')}</>,
    sales: <>When a business line is {num('salesDropPct', 5, 95)}% or more below the last 4 weeks (same weekday)</>,
    feedback: <>When the same complaint comes up {num('repeatCount', 2, 100)} times or more. Serious ones (injury, theft, harassment) always.</>,
    review: <>1 or 2 stars</>,
  };
  return (
    <form action={action}>
      <input type="hidden" name="topics" value={topics.map((t) => t.key).join()} />
      <input type="hidden" name="watched" value={watchable.map((w) => w.key).join()} />
      <ul>
        {topics.map((t) => (
          <li key={t.key} className="border-t border-line py-3.5 first:border-0 first:pt-0">
            <label className="flex cursor-pointer items-center gap-2.5 font-medium">
              <input type="checkbox" name={`on_${t.key}`} defaultChecked={s.enabled[t.key]} className="h-4 w-4 accent-[var(--accent)]" />
              {t.label}
            </label>
            <div className="mt-2 pl-6.5 text-sm leading-9 text-muted">{extra[t.key] ?? t.hint}</div>
          </li>
        ))}
      </ul>
      <fieldset className="mt-2 border-t border-line pt-4">
        <legend className="sr-only">Sources to watch</legend>
        <p className="font-medium">Sources to watch</p>
        <p className="mb-2 text-sm text-muted">Untick one that is closed for a while, so it does not raise alerts.</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {watchable.map((w) => (
            <label key={w.key} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" name={`watch_${w.key}`} defaultChecked={!s.mutedSources.includes(w.key)} className="accent-[var(--accent)]" />
              {w.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button disabled={pending} className={`${btn} mt-4`}>Save settings</button>
      <Note s={state} />
    </form>
  );
}
