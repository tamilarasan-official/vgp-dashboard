import Link from 'next/link';
import { apiGet, fmtDateTime, fmtINR, fmtINRShort, fmtInt, pctChange } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { fmtDay, RANGES, resolveRange } from '@/lib/dates';
import { BarChart, Card, Delta, Empty, HBars, Kpi, RangeTabs } from '@/components/ui';

type Mix = { label: string; sales: number; bills: number };
type Totals = { sales: number; net: number; tax: number; discount: number; gross: number; bills: number; avgBill: number };
type Semnox = {
  lastSyncedAt: string | null;
  sites: { code: string; lastDate: string }[];
  kpis: Totals;
  previous: Totals;
  daily: { date: string; sales: number; bills: number }[];
  byProperty: { code: string; sales: number; bills: number }[];
  byGroup: Mix[];
  byPos: Mix[];
  byHour: { hour: number; sales: number; bills: number }[];
};

const NAMES: Record<string, string> = { WW: 'Wonder World', IR: 'Ice Rink' };

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ range?: string; property?: string }> }) {
  await requirePerm('tickets');
  const sp = await searchParams;
  const r = resolveRange(sp.range);
  const property = sp.property === 'WW' || sp.property === 'IR' ? sp.property : undefined;
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(property ? { property } : {}) });
  const d = await apiGet<Semnox>(`/semnox/summary?${q}`);
  const k = d?.kpis;
  const p = d?.previous;
  const hourly = Array.from({ length: 24 }, (_, h) => d?.byHour.find((x) => x.hour === h)?.sales ?? 0);
  const firstHour = hourly.findIndex((v) => v > 0);
  const lastHour = 23 - [...hourly].reverse().findIndex((v) => v > 0);
  const hours = firstHour < 0 ? [] : hourly.slice(firstHour, lastHour + 1).map((v, i) => ({ label: `${(firstHour + i) % 12 || 12}${firstHour + i < 12 ? 'a' : 'p'}`, value: v }));
  const link = (prop?: string) => `/tickets?${new URLSearchParams(Object.entries({ range: r.key, property: prop }).filter(([, v]) => v) as [string, string][])}`;
  const hasWW = d?.sites.some((s) => s.code === 'WW');

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="sr-only">Tickets &amp; Rides</h1>
          <p className="text-sm text-muted">Semnox / Tixera · updated {fmtDateTime(d?.lastSyncedAt ?? null)} (hourly)</p>
        </div>
        <RangeTabs ranges={RANGES} current={r.key} base="/tickets" extra={{ property }} />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="py-1.5 text-muted">Property:</span>
        {['', 'WW', 'IR'].map((c) => (
          <Link key={c || 'all'} href={link(c || undefined)} className={`rounded-full border px-3.5 py-1.5 ${(property ?? '') === c ? 'border-foreground bg-foreground text-background' : 'border-line bg-card hover:bg-subtle'}`}>
            {c ? NAMES[c] : 'All'}
          </Link>
        ))}
      </div>

      {d && !hasWW && (
        <p className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-700 dark:text-amber-300">
          Wonder World is not included yet: its Tixera login does not have access to the bill-level report. Ice Rink is live.
        </p>
      )}

      {!d ? (
        <Card>
          <Empty text="Ticket data could not be loaded." />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi title="Sales (incl. tax)" live value={fmtINRShort(k!.sales)} sub={<Delta value={pctChange(k!.sales, p!.sales)} />} sources={['semnox']} />
            <Kpi title="Bills" value={fmtInt(k!.bills)} sub={<Delta value={pctChange(k!.bills, p!.bills)} />} />
            <Kpi title="Average bill" value={fmtINR(k!.avgBill)} sub={<Delta value={pctChange(k!.avgBill, p!.avgBill)} />} />
            <Kpi title="Discounts" value={fmtINRShort(k!.discount)} sub={<span className="text-xs text-muted">tax {fmtINRShort(k!.tax)} · net {fmtINRShort(k!.net)}</span>} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Daily sales" sources={['semnox']}>
              <BarChart data={d.daily.map((x) => ({ label: fmtDay(x.date), value: x.sales, title: `${fmtDay(x.date)} · ${fmtInt(x.bills)} bills` }))} format={fmtINR} />
            </Card>
            <Card title="Sales by hour">
              <BarChart data={hours} format={fmtINR} color="#3dd6b0" />
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Card title="By product group">
              {d.byGroup.length ? <HBars rows={d.byGroup.map((g) => ({ label: g.label, value: g.sales, sub: `${fmtInt(g.bills)} bills` }))} format={fmtINR} limit={12} sub color="linear-gradient(90deg,#8b7cf6,#c4b5fd)" /> : <Empty />}
            </Card>
            <Card title="By POS counter">
              {d.byPos.length ? <HBars rows={d.byPos.map((g) => ({ label: g.label, value: g.sales, sub: `${fmtInt(g.bills)} bills` }))} format={fmtINR} limit={12} sub /> : <Empty />}
            </Card>
            <Card title="By property">
              {d.byProperty.length ? <HBars rows={d.byProperty.map((g) => ({ label: NAMES[g.code] ?? g.code, value: g.sales, sub: `${fmtInt(g.bills)} bills` }))} format={fmtINR} sub color="linear-gradient(90deg,#4fa3f7,#3dd6b0)" /> : <Empty />}
            </Card>
          </div>
          <p className="pb-2 text-center text-xs text-muted">Sales include tax, after discounts. Downloaded hourly from Tixera web reports (bill level). No customer or cashier details are stored.</p>
        </>
      )}
    </main>
  );
}
