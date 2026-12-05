import Link from 'next/link';
import { apiGet, fmtDateTime, fmtINR, fmtINRShort, fmtInt, pctChange } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { fmtDay, RANGES, resolveRange } from '@/lib/dates';
import { BarChart, Card, Delta, Donut, Empty, HBars, Kpi, RangeTabs } from '@/components/ui';

type Mix = { label: string; sales: number; bills: number };
type Totals = { sales: number; netOfTax: number; core: number; discount: number; tax: number; charges: number; bills: number; avgBill: number; persons: number; cancelled: number; cancelledValue: number; complimentary: number };
type Fnb = {
  range: { from: string; to: string };
  lastSyncedAt: string | null;
  kpis: Totals;
  previous: Totals;
  daily: { date: string; sales: number; bills: number }[];
  byHour: { hour: number; sales: number; bills: number }[];
  byOutlet: { restId: string; name: string; propertyCode: string | null; sales: number; bills: number; avgBill: number; cancelled: number }[];
  byProperty: { code: string; sales: number; bills: number }[];
  byOrderType: Mix[];
  byOrderFrom: Mix[];
  byPayment: Mix[];
  topItems: { name: string; category: string | null; qty: number; sales: number }[];
  topCategories: { label: string; qty: number; sales: number }[];
  outlets: { restId: string; name: string; propertyCode: string | null }[];
};

const PROPERTY_NAMES: Record<string, string> = { WW: 'Wonder World', IR: 'Ice Rink', VEL: 'Velocity', FLY: 'Fly Dining', OUT: 'Roadside (outside VGP)', UNASSIGNED: 'Not mapped yet' };

export default async function FnbPage({ searchParams }: { searchParams: Promise<{ range?: string; property?: string; outlet?: string }> }) {
  await requirePerm('fnb');
  const sp = await searchParams;
  const r = resolveRange(sp.range);
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(sp.property ? { property: sp.property } : {}), ...(sp.outlet ? { outlet: sp.outlet } : {}) });
  const d = await apiGet<Fnb>(`/petpooja/summary?${q}`);
  const k = d?.kpis;
  const p = d?.previous;
  const hourly = Array.from({ length: 24 }, (_, h) => d?.byHour.find((x) => x.hour === h)?.sales ?? 0);
  const firstHour = hourly.findIndex((v) => v > 0);
  const lastHour = 23 - [...hourly].reverse().findIndex((v) => v > 0);
  const hours = firstHour < 0 ? [] : hourly.slice(firstHour, lastHour + 1).map((v, i) => ({ label: `${(firstHour + i) % 12 || 12}${firstHour + i < 12 ? 'a' : 'p'}`, value: v }));
  const filters = { property: sp.property, outlet: sp.outlet };
  const link = (extra: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ range: r.key, ...filters, ...extra }).filter(([, v]) => v) as [string, string][]);
    return `/fnb?${s}`;
  };

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-4">
        <div>
          <h1 className="text-xl font-semibold">Food &amp; Beverage</h1>
          <p className="text-sm text-muted">Petpooja POS · {d?.outlets.length ?? 0} outlets · updated {fmtDateTime(d?.lastSyncedAt ?? null)} (every 30 min)</p>
        </div>
        <RangeTabs ranges={RANGES} current={r.key} base="/fnb" extra={filters} />
      </div>

      {/* filters */}
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="py-1.5 text-muted">Property:</span>
        {['', 'WW', 'IR', 'VEL', 'FLY', 'OUT', 'UNASSIGNED'].map((c) => (
          <Link key={c || 'all'} href={link({ property: c || undefined, outlet: undefined })} className={`rounded-lg border px-3 py-1.5 ${(sp.property ?? '') === c ? 'border-accent bg-accent text-white' : 'border-line bg-card hover:bg-subtle'}`}>
            {c ? PROPERTY_NAMES[c] : 'All'}
          </Link>
        ))}
        {sp.outlet && (
          <Link href={link({ outlet: undefined })} className="rounded-lg border border-accent px-3 py-1.5 text-accent">
            Outlet: {d?.outlets.find((o) => o.restId === sp.outlet)?.name} ✕
          </Link>
        )}
      </div>

      {!d ? (
        <Card>
          <Empty text="F&B data could not be loaded." />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi title="Sales (incl. tax)" live value={fmtINRShort(k!.sales)} sub={<Delta value={pctChange(k!.sales, p!.sales)} />} sources={['petpooja']} />
            <Kpi title="Bills" value={fmtInt(k!.bills)} sub={<Delta value={pctChange(k!.bills, p!.bills)} />} />
            <Kpi title="Average bill" value={fmtINR(k!.avgBill)} sub={<Delta value={pctChange(k!.avgBill, p!.avgBill)} />} />
            <Kpi title="Discounts" value={fmtINRShort(k!.discount)} sub={<span className="text-xs text-muted">{k!.core ? ((k!.discount / (k!.core + k!.discount)) * 100).toFixed(1) : 0}% of gross · tax {fmtINRShort(k!.tax)}</span>} />
            <Kpi
              title="Cancelled bills"
              value={fmtInt(k!.cancelled)}
              sub={<span className="text-xs text-muted">{fmtINRShort(k!.cancelledValue)} · {fmtInt(k!.complimentary)} complimentary</span>}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Daily sales" sources={['petpooja']}>
              <BarChart data={d.daily.map((x) => ({ label: fmtDay(x.date), value: x.sales, title: `${fmtDay(x.date)} · ${fmtInt(x.bills)} bills` }))} format={fmtINR} />
            </Card>
            <Card title="Sales by hour">
              <BarChart data={hours} format={fmtINR} color="#3dd6b0" />
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Outlets">
              {d.byOutlet.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
                      <tr className="border-b border-line">
                        <th className="py-2 pr-3 font-semibold">Outlet</th>
                        <th className="px-3 font-semibold">Property</th>
                        <th className="px-3 text-right font-semibold">Sales</th>
                        <th className="px-3 text-right font-semibold">Bills</th>
                        <th className="px-3 text-right font-semibold">Avg bill</th>
                        <th className="px-3 text-right font-semibold">Cancelled</th>
                        <th className="pl-3 font-semibold">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.byOutlet.map((o) => (
                        <tr key={o.restId} className="border-b border-line/60 last:border-0">
                          <td className="py-2.5 pr-3 font-medium">
                            <Link href={link({ outlet: o.restId })} className="hover:text-accent">
                              {o.name}
                            </Link>
                          </td>
                          <td className="px-3 text-muted">{o.propertyCode ? PROPERTY_NAMES[o.propertyCode] : <span className="text-amber-700 dark:text-amber-400">Not mapped</span>}</td>
                          <td className="px-3 text-right font-semibold tabular-nums">{fmtINR(o.sales)}</td>
                          <td className="px-3 text-right tabular-nums">{fmtInt(o.bills)}</td>
                          <td className="px-3 text-right tabular-nums">{fmtINR(o.avgBill)}</td>
                          <td className="px-3 text-right tabular-nums">{o.cancelled || '–'}</td>
                          <td className="w-32 pl-3">
                            <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                              <div className="h-full rounded-full bg-accent" style={{ width: `${k!.sales ? (o.sales / k!.sales) * 100 : 0}%` }} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty />
              )}
            </Card>
            <Card title="Payment modes">
              <Donut center={fmtINRShort(k!.sales)} centerSub="collected" format={fmtINRShort} items={d.byPayment.map((x) => ({ label: x.label, value: x.sales }))} />
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card title="Top items" className="xl:col-span-2">
              <HBars rows={d.topItems.map((i) => ({ label: i.name, value: i.sales, sub: `${fmtInt(i.qty)} sold · ${i.category ?? ''}` }))} format={fmtINR} limit={10} sub color="linear-gradient(90deg,#f97316,#fdba74)" />
            </Card>
            <Card title="Top categories">
              <HBars rows={d.topCategories.map((c) => ({ label: c.label, value: c.sales }))} format={fmtINRShort} limit={10} />
            </Card>
            <Card title="Order type & channel">
              <HBars rows={d.byOrderType.map((x) => ({ label: x.label, value: x.sales }))} format={fmtINRShort} color="linear-gradient(90deg,#4fa3f7,#3dd6b0)" />
              <div className="mt-4 border-t border-line pt-3">
                <HBars rows={d.byOrderFrom.map((x) => ({ label: x.label === 'POS' ? 'Counter (POS)' : x.label, value: x.sales }))} format={fmtINRShort} color="linear-gradient(90deg,#8b7cf6,#c4b5fd)" />
              </div>
            </Card>
          </div>
          <p className="pb-2 text-center text-xs text-muted">Sales include tax and exclude cancelled bills. Customer details from Petpooja are not stored.</p>
        </>
      )}
    </main>
  );
}
