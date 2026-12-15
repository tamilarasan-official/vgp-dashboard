import { apiGet, fmtDateTime } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { Card, Empty } from '@/components/ui';
import { AddRecipient, Recipient, RecipientRow, Settings, SettingsForm, Topic } from './forms';

type Source = { key: string; label: string; state: 'ok' | 'late' | 'stopped' | 'never'; lastSuccess: string | null; lastError: string | null; muted: boolean };
type Data = {
  mail: { configured: boolean; sender: string | null };
  topics: Topic[];
  settings: Settings;
  recipients: Recipient[];
  sources: Source[];
  watchable: { key: string; label: string }[];
  syncEnabled: boolean;
  log: { id: string; at: string; topic: string; subject: string; recipients: number; status: string; error: string | null }[];
};
const STATE = { ok: ['Working', 'bg-emerald-500'], late: ['Late', 'bg-amber-500'], stopped: ['Stopped', 'bg-rose-500'], never: ['No data yet', 'bg-slate-400'] } as const;

export default async function NotificationsPage() {
  await requirePerm('notify');
  const d = await apiGet<Data>('/alerts');
  if (!d) return <main className="p-4 lg:p-0"><Empty text="Could not load the settings. Please try again." /></main>;
  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      {!d.mail.configured && (
        <div className="rounded-[26px] border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-sm">
          <b>Mail is not set up yet.</b> Alerts appear under the bell, but no mails are sent. Add SMTP_USER and SMTP_PASSWORD to the server settings, then use “Send test”.
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Card title="Who gets mails" right={d.mail.sender && <span className="break-all text-xs text-muted">Sent from {d.mail.sender}</span>}>
            {d.recipients.length ? d.recipients.map((r) => <RecipientRow key={r.id} r={r} topics={d.topics} canTest={d.mail.configured} />) : <p className="pb-4 text-sm text-muted">Nobody yet. Add the first person below.</p>}
            <div className="border-t border-line pt-4">
              <AddRecipient topics={d.topics} />
            </div>
          </Card>
          <Card title="Sources now">
            {!d.syncEnabled && <p className="mb-3 text-sm text-amber-700 dark:text-amber-400">Automatic sync is switched off on this server, so nothing is being watched.</p>}
            <ul>
              {d.sources.map((s) => (
                <li key={s.key} className="flex items-start gap-3 border-t border-line py-2.5 text-sm first:border-0 first:pt-0">
                  <i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${STATE[s.state][1]}`} />
                  <div className="min-w-0 flex-1">
                    {s.label}
                    {s.muted && <span className="ml-2 text-xs text-muted">(not watched)</span>}
                    {s.lastError && <div className="break-words text-xs text-rose-600 dark:text-rose-400">{s.lastError}</div>}
                  </div>
                  <div className="shrink-0 text-right">
                    {STATE[s.state][0]}
                    <div className="text-xs text-muted">{s.lastSuccess ? fmtDateTime(s.lastSuccess) : '–'}</div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <Card title="When to alert">
          <SettingsForm key={JSON.stringify(d.settings)} s={d.settings} topics={d.topics} watchable={d.watchable} />
        </Card>
      </div>
      <Card title="Last mails">
        {!d.log.length ? <Empty text="No mails sent yet" /> : (
          <ul className="text-sm">
            {d.log.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-x-4 border-t border-line py-2 first:border-0">
                <span className="w-full shrink-0 text-xs sm:w-32 text-muted tabular-nums">{fmtDateTime(l.at)}</span>
                <span className="min-w-0 flex-1 break-words">{l.subject}</span>
                {l.status === 'sent' ? <span className="text-xs text-muted">{l.recipients} {l.recipients === 1 ? 'person' : 'people'}</span> : <span className="text-xs text-rose-600 dark:text-rose-400">Not sent: {l.error}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
