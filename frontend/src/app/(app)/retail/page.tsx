import Link from 'next/link';
import { apiGet, fmtDateTime, fmtINR, fmtINRShort, fmtInt, pctChange } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { fmtDay, RANGES, resolveRange } from '@/lib/dates';
import { BarChart, Card, Delta, Donut, Empty, HBars, Kpi, RangeTabs } from '@/components/ui';

type Mix = { label: string; sales: number; bills: number };
type Totals = { sales: number; tax: number; discount: number; bills: number; avgBill: number };
type Retail = {
  lastSyncedAt: string | null;
  shops: string[];
  kpis: Totals;
  previous: Totals;
  daily: { date: string; sales: number; bills: number }[];
  byShop: Mix[];
  byPayment: Mix[];
};

const MODE: Record<string, string> = { upi: 'UPI', cash: 'Cash', card: 'Card', other: 'Other' };

export default async function RetailPage({ searchParams }: { searchParams: Promise<{ range?: string; shop?: string }> }) {
  await requirePerm('retail');
  const sp = await searchParams;
  const r = resolveRange(sp.range);
  const shop = sp.shop ? String(sp.shop).slice(0, 80) : undefined;
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(shop ? { shop } : {}) });
  const d = await apiGet<Retail>(`/retail/summary?${q}`);
  const k = d?.kpis;
  const p = d?.previous;
  const link = (s?: string) => `/retail?${new URLSearchParams(Object.entries({ range: r.key, shop: s }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="sr-only">Retail</h1>
          <p className="text-sm text-muted">Petpooja Retail · {d?.shops.length ?? 0} shops · updated {fmtDateTime(d?.lastSyncedAt ?? null)} (hourly)</p>
        </div>
        <RangeTabs ranges={RANGES} current={r.key} base="/retail" extra={{ shop }} />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="py-1.5 text-muted">Shop:</span>
        {['', ...(d?.shops ?? [])].map((s) => (
          <Link key={s || 'all'} href={link(s || undefined)} className={`rounded-full border px-3.5 py-1.5 ${(shop ?? '') === s ? 'border-foreground bg-foreground text-background' : 'border-line bg-card hover:bg-subtle'}`}>
            {s || 'All'}
          </Link>
        ))}
      </div>

      {!d ? (
        <Card>
          <Empty text="Retail data could not be loaded." />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi title="Sales (incl. tax)" live value={fmtINRShort(k!.sales)} sub={<Delta value={pctChange(k!.sales, p!.sales)} />} sources={['retail']} />
            <Kpi title="Invoices" value={fmtInt(k!.bills)} sub={<Delta value={pctChange(k!.bills, p!.bills)} />} />
            <Kpi title="Average bill" value={fmtINR(k!.avgBill)} sub={<Delta value={pctChange(k!.avgBill, p!.avgBill)} />} />
            <Kpi title="Tax" value={fmtINRShort(k!.tax)} sub={<span className="text-xs text-muted">discounts {fmtINRShort(k!.discount)}</span>} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Daily sales" sources={['retail']}>
              <BarChart data={d.daily.map((x) => ({ label: fmtDay(x.date), value: x.sales, title: `${fmtDay(x.date)} · ${fmtInt(x.bills)} invoices` }))} format={fmtINR} />
            </Card>
            <Card title="Payment modes">
              <Donut center={fmtINRShort(k!.sales)} centerSub="collected" format={fmtINRShort} items={d.byPayment.map((x) => ({ label: MODE[x.label] ?? x.label, value: x.sales }))} />
            </Card>
          </div>

          <Card title="Shops">
            {d.byShop.length ? <HBars rows={d.byShop.map((s) => ({ label: s.label, value: s.sales, sub: `${fmtInt(s.bills)} invoices · avg ${fmtINR(s.bills ? s.sales / s.bills : 0)}` }))} format={fmtINR} sub color="linear-gradient(90deg,#f59e0b,#fcd34d)" /> : <Empty />}
          </Card>
          <p className="pb-2 text-center text-xs text-muted">Sales include tax. Read hourly from the Petpooja Retail sales register (invoice level). Customer and salesperson details are not stored.</p>
        </>
      )}
    </main>
  );
}
