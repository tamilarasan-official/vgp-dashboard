import Link from 'next/link';
import { apiGet, can, fmtDateTime, fmtINR, fmtINRShort } from '@/lib/api';
import { fmtDay, istToday } from '@/lib/dates';
import { requirePerm } from '@/lib/guard';
import { ExportLinks } from '@/components/export-links';
import { BarChart, Card, Meter } from '@/components/ui';
import { TargetForm, WriteNow } from './forms';
import { LeaksCard } from './leaks';

type Line = { key: string; label: string; target: number | null; actual: number; projected: number | null; low: number | null; high: number | null; error: { total: number; daily: number } | null; daysOfHistory: number };
type Outlook = {
  month: string;
  today: string;
  current: boolean;
  lines: Line[];
  total: Pick<Line, 'target' | 'actual' | 'projected' | 'low' | 'high'>;
  next14: { date: string; value: number }[];
  notForecast: string[];
  minDays: number;
};
type Week = { id: number; title: string; source: string; createdAt: string; headline: string; points: { kind: 'good' | 'bad' | 'info'; title: string; detail: string }[]; actions: string[] };

const MARK = { good: ['▲', 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'], bad: ['▼', 'bg-rose-500/15 text-rose-700 dark:text-rose-400'], info: ['i', 'bg-sky-500/15 text-sky-700 dark:text-sky-400'] } as const;

function Note({ w }: { w: Week }) {
  return (
    <>
      <p className="max-w-4xl text-[22px] font-light leading-snug tracking-tight">{w.headline}</p>
      <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
        {w.points.map((p) => (
          <div key={p.title} className="flex gap-3">
            <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${MARK[p.kind]?.[1] ?? MARK.info[1]}`}>{MARK[p.kind]?.[0] ?? 'i'}</span>
            <div>
              <h3 className="font-medium">{p.title}</h3>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">{p.detail}</p>
            </div>
          </div>
        ))}
      </div>
      {w.actions.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-subtle px-5 py-4">
          <h3 className="font-medium">Worth doing this week</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">{w.actions.map((a) => <li key={a}>{a}</li>)}</ol>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">
        {w.source === 'ai' ? 'Written by AI from the dashboard’s figures. Reasons are suggestions; please check before acting.' : 'Made from the figures only (AI was not available).'} {fmtDateTime(w.createdAt)}
      </p>
    </>
  );
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ month?: string; leaks?: string }> }) {
  const me = await requirePerm('insights');
  const today = istToday();
  const sp = await searchParams;
  const asked = sp.month ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
  const [o, weeks] = await Promise.all([apiGet<Outlook>(`/insights/outlook?month=${month}`), apiGet<Week[]>('/insights/weekly')]);
  const edit = can(me, 'notify');
  const shift = (n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
  const monthName = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const [latest, ...older] = weeks ?? [];
  const t = o?.total;
  const monthLast = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  const lineError = o?.lines.filter((l) => l.error).map((l) => `${l.label} ${(l.error!.total * 100).toFixed(0)}%`).join(', ');
  const state = (l: { target: number | null; projected: number | null; actual: number }) => {
    if (!l.target) return null;
    if (l.actual >= l.target) return <b className="text-emerald-700 dark:text-emerald-400">Reached</b>;
    if (l.projected == null) return o?.current ? null : <b className="text-rose-700 dark:text-rose-400">Missed</b>;
    const gap = l.projected - l.target;
    return gap >= 0 ? <b className="text-emerald-700 dark:text-emerald-400">On track</b> : <b className="text-rose-700 dark:text-rose-400">{fmtINRShort(-gap)} short</b>;
  };

  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      <LeaksCard range={sp.leaks} month={month} />
      <Card title={latest ? `Week of ${latest.title}` : 'Weekly insight'} right={edit && <WriteNow again={!!latest} />}>
        {latest ? <Note w={latest} /> : <p className="text-sm text-muted">Every week a short note appears here: what changed, what may be behind it, and what to do. {edit ? 'You can also write the first one now.' : ''}</p>}
        {older.length > 0 && (
          <div className="mt-5 border-t border-line pt-3">
            {older.map((w) => (
              <details key={w.id} className="py-1.5">
                <summary className="cursor-pointer text-sm"><span className="text-muted">{w.title}:</span> {w.headline}</summary>
                <div className="mt-4 pb-4"><Note w={w} /></div>
              </details>
            ))}
          </div>
        )}
      </Card>

      {o && t && (
        <>
          <Card
            title={`Target and actual, ${monthName}`}
            right={
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link href={`/insights?month=${shift(-1)}`} className="rounded-full border border-line px-3 py-1.5 hover:bg-subtle">Previous</Link>
                <Link href={`/insights?month=${shift(1)}`} className="rounded-full border border-line px-3 py-1.5 hover:bg-subtle">Next</Link>
                {month <= today.slice(0, 7) && <ExportLinks from={`${month}-01`} to={o.current ? today : monthLast} />}
              </div>
            }
          >
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-[40px] font-light leading-none tracking-tight tabular-nums">{fmtINRShort(t.actual)}</span>
              <span className="text-sm text-muted">
                {t.target ? `${((t.actual / t.target) * 100).toFixed(0)}% of the ${fmtINRShort(t.target)} target` : 'No target set'}
                {t.projected != null && `. Estimated month-end: ${fmtINRShort(t.projected)} (${fmtINRShort(t.low!)} to ${fmtINRShort(t.high!)})`}
              </span>
            </div>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="pb-2 font-medium">Business line</th>
                    <th className="pb-2 pl-5 text-right font-medium">Target</th>
                    <th className="pb-2 pl-5 text-right font-medium">Sales so far</th>
                    <th className="w-44 pb-2 pl-6 font-medium">Achieved</th>
                    {o.current && <th className="pb-2 pl-5 text-right font-medium">Estimated month-end</th>}
                    <th className="pb-2 pl-6 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {o.lines.map((l) => (
                    <tr key={l.key} className="border-b border-line/60 last:border-0">
                      <td className="whitespace-nowrap py-3">{l.label}</td>
                      <td className="pl-5 text-right">{l.target ? fmtINR(l.target) : <span className="text-muted">–</span>}</td>
                      <td className="pl-5 text-right">{fmtINR(l.actual)}</td>
                      <td className="pl-6">
                        {l.target ? <span className="flex items-center gap-2.5"><Meter value={l.actual / l.target} color="var(--accent)" /><span className="w-10 text-right">{((l.actual / l.target) * 100).toFixed(0)}%</span></span> : <span className="text-muted">–</span>}
                      </td>
                      {o.current && <td className="pl-5 text-right">{l.projected != null ? fmtINRShort(l.projected) : <span className="text-muted">too little history</span>}</td>}
                      <td className="whitespace-nowrap pl-6">{state(l) ?? <span className="text-muted">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {edit && <TargetForm key={`${month}${o.lines.map((l) => l.target).join()}`} month={month} lines={o.lines} />}
          </Card>

          {o.current && (
            <Card title="Sales forecast, next 14 days" right={o.next14.length > 0 && <span className="text-sm text-muted">{fmtINRShort(o.next14.reduce((s, d) => s + d.value, 0))} in total</span>}>
              {o.next14.length ? (
                <div className="no-scrollbar overflow-x-auto"><div className="min-w-[600px]"><BarChart height={200} format={fmtINRShort} data={o.next14.map((d) => ({ label: `${new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' })} ${Number(d.date.slice(8))}`, value: d.value, title: `${fmtDay(d.date)}: about ${fmtINR(d.value)}` }))} /></div></div>
              ) : (
                <p className="py-6 text-center text-sm text-muted">Not enough history yet.</p>
              )}
              <p className="mt-4 max-w-4xl text-xs leading-relaxed text-muted">
                An estimate from the last 8 weeks: the recent sales level and the usual pattern of each weekday. It does not know about holidays, weather, events or price changes.
                {lineError && ` Tested on the last 14 days, the total was off by: ${lineError}.`}
                {o.notForecast.length > 0 && ` Not included, because there are fewer than ${o.minDays} days of sales: ${o.notForecast.join(', ')}.`}
              </p>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
