import Link from 'next/link';
import { apiGet, fmtINRShort } from '@/lib/api';
import { addDays, fmtDay, istToday } from '@/lib/dates';
import { Card } from '@/components/ui';
import { AutoRefresh } from '@/components/auto-refresh';
import { DetailTable } from '@/components/detail-table';

type Leak = { key: string; kind: 'loss' | 'opportunity' | 'factor'; area: string; title: string; impact: number | null; rough: boolean; evidence: string[] };
type Data = {
  from: string;
  to: string;
  days: number;
  prevFrom: string;
  prevTo: string;
  totalLoss: number;
  totalOpportunity: number;
  items: Leak[];
  advice: { headline: string; fixes: { key: string; cause: string; fix: string }[] } | null;
  writing: boolean;
};

export const LEAK_RANGES = [
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: 'month', label: 'This month' },
  { key: 'lastmonth', label: 'Last month' },
] as const;

function period(key: string) {
  const y = addDays(istToday(), -1); // finished days only
  if (key === '7') return { from: addDays(y, -6), to: y };
  if (key === 'month') return { from: `${y.slice(0, 7)}-01`, to: y };
  if (key === 'lastmonth') {
    const end = addDays(`${istToday().slice(0, 7)}-01`, -1);
    return { from: `${end.slice(0, 7)}-01`, to: end };
  }
  return { from: addDays(y, -29), to: y };
}

const KIND = {
  loss: ['Lost', 'bg-rose-500/15 text-rose-700 dark:text-rose-400'],
  opportunity: ['Within reach', 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'],
  factor: ['Behind it', 'bg-sky-500/15 text-sky-700 dark:text-sky-400'],
} as const;

/** Insights: where sales were lost (or could be gained), why, and what to do about it. */
export async function LeaksCard({ range, month }: { range?: string; month: string }) {
  const key = LEAK_RANGES.some((r) => r.key === range) ? range! : '30';
  const p = period(key);
  const d = await apiGet<Data>(`/insights/leaks?from=${p.from}&to=${p.to}`);
  const tabs = (
    <div className="no-scrollbar flex max-w-full overflow-x-auto rounded-full border border-line bg-background p-1 text-[12.5px]">
      {LEAK_RANGES.map((r) => (
        <Link key={r.key} href={`/insights?month=${month}&leaks=${r.key}`} scroll={false} className={`whitespace-nowrap rounded-full px-3 py-1.5 ${r.key === key ? 'bg-foreground font-medium text-background' : 'text-muted hover:text-foreground'}`}>
          {r.label}
        </Link>
      ))}
    </div>
  );
  if (!d) return <Card title="Where sales are slipping" right={tabs}><p className="text-sm text-muted">The figures could not be loaded. Please refresh the page.</p></Card>;
  const fix = (k: string) => d.advice?.fixes.find((f) => f.key === k);

  return (
    <Card title="Where sales are slipping" right={tabs}>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <div className="text-xs text-muted">Lost against a normal level</div>
          <div className="text-[32px] font-light leading-none tabular-nums text-rose-600 dark:text-rose-400">{fmtINRShort(d.totalLoss)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">More within reach</div>
          <div className="text-[32px] font-light leading-none tabular-nums text-emerald-600 dark:text-emerald-400">{fmtINRShort(d.totalOpportunity)}</div>
        </div>
        <p className="text-xs text-muted">
          {fmtDay(d.from)} – {fmtDay(d.to)} ({d.days} finished days). “Normal” is the same weekday over the 8 weeks before.
        </p>
      </div>

      {d.advice ? (
        <p className="mt-4 max-w-4xl text-[20px] font-light leading-snug tracking-tight">{d.advice.headline}</p>
      ) : d.writing ? (
        <p className="mt-4 text-sm text-muted">
          The AI is working out the causes and fixes. This updates by itself in a few seconds.
          <AutoRefresh seconds={12} />
        </p>
      ) : null}

      {!d.items.length ? (
        <p className="mt-4 text-sm text-muted">No clear leaks in this period: no day fell far below normal and no outlet or shop dropped sharply.</p>
      ) : (
        <ol className="mt-5 grid gap-3 lg:grid-cols-2">
          {d.items.slice(0, 10).map((i) => {
            const f = fix(i.key);
            return (
              <li key={i.key} className="rounded-2xl border border-line bg-subtle/50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${KIND[i.kind][1]}`}>{KIND[i.kind][0]}</span>
                  <span className="text-xs text-muted">{i.area}</span>
                  {i.impact != null && (
                    <span className="ml-auto font-medium tabular-nums">
                      {i.rough ? '≈ ' : ''}
                      {fmtINRShort(i.impact)}
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-[15px] font-medium">{i.title}</h3>
                <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-muted">
                  {i.evidence.slice(0, 3).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
                {f && (
                  <div className="mt-3 space-y-1 border-t border-line pt-2.5 text-[13px]">
                    <p>
                      <span className="text-muted">Likely cause: </span>
                      {f.cause}
                    </p>
                    <p>
                      <span className="font-medium">Fix: </span>
                      {f.fix}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <DetailTable
        title="Every item found"
        columns={[{ label: 'Type' }, { label: 'Area' }, { label: 'What' }, { label: 'Rupees', num: true }, { label: 'Evidence' }, { label: 'Likely cause' }, { label: 'Fix' }]}
        rows={d.items.map((i) => [KIND[i.kind][0], i.area, i.title, i.impact == null ? '–' : `${i.rough ? '≈ ' : ''}${fmtINRShort(i.impact)}`, <span key="e" className="text-muted">{i.evidence.join(' · ')}</span>, fix(i.key)?.cause ?? '–', fix(i.key)?.fix ?? '–'])}
        note="≈ marks rough estimates (missed calls and untouched leads use this period's lead-to-ticket rate and average ticket bill; weekdays show what 20% more would add)."
      />
    </Card>
  );
}
