import Link from 'next/link';
import { apiGet, fmtINR, fmtINRShort, fmtInt } from '@/lib/api';
import { fmtDay, istToday, RANGES, resolveRange } from '@/lib/dates';
import { BarChart, Card, Donut, HBars, Kpi, RangeTabs } from '@/components/ui';

type Reg = {
  range: { from: string; to: string };
  empty: boolean;
  bucket: 'day' | 'month';
  kpis: { salesGross: number; salesNet: number; outputTax: number; purchaseGross: number; purchaseNet: number; inputTax: number; receipts: number; payments: number; salesVouchers: number };
  monthly: { month: string; sales: number; purchases: number; receipts: number; payments: number }[];
  byCompany: { company: string; sales: number; purchases: number }[];
  topIncome: { ledger: string; amount: number }[];
  topPurchase: { ledger: string; amount: number }[];
  collection: { label: string; amount: number }[];
  coverage: { company: string; type: string; first: string; last: string; vouchers: number }[];
};

export const TALLY_COMPANIES = [
  { key: '', label: 'Both companies' },
  { key: 'VGP Promoters Private Limited', label: 'VGP Promoters (Park)' },
  { key: 'VGP Madras Canteen LLP', label: 'Madras Canteen (F&B)' },
];
const short = (c: string) => (c.startsWith('VGP Promoters') ? 'VGP Promoters (Park)' : c.startsWith('VGP Madras') ? 'Madras Canteen (F&B)' : c);
const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const ORDER = ['Sales', 'Credit Note', 'Receipt', 'Purchase', 'Debit Note', 'Payment', 'Contra', 'Journal'];

/** Accounts figures from the uploaded Tally voucher registers (financial year to date). */
const TALLY_RANGES = [...RANGES, { key: 'fy', label: 'Financial year' }] as const;

/** Range for the accounts page: the usual tabs plus the financial year (default, as Tally is uploaded with a lag). */
export function tallyRange(key?: string) {
  if (key && key !== 'fy' && RANGES.some((r) => r.key === key)) return resolveRange(key);
  const t = istToday();
  const y = Number(t.slice(0, 4));
  return { key: 'fy', from: Number(t.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`, to: t, label: 'Financial year' };
}

export async function TallySummary({ company, range }: { company?: string; range?: string }) {
  const r = tallyRange(range);
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(company ? { company } : {}) });
  const d = await apiGet<Reg>(`/tally/registers?${q}`);
  if (!d || d.empty) return null;
  const k = d.kpis;
  const lastData = d.coverage.filter((c) => c.type === 'Sales').map((c) => c.last).sort()[0] ?? null;
  const link = (c: string) => `/tally?${new URLSearchParams({ ...(c ? { company: c } : {}), range: r.key })}`;
  const companies = [...new Set(d.coverage.map((c) => c.company))];
  const types = [...new Set(d.coverage.map((c) => c.type))].sort((a, b) => (ORDER.indexOf(a) + 99 * +(ORDER.indexOf(a) < 0)) - (ORDER.indexOf(b) + 99 * +(ORDER.indexOf(b) < 0)));
  const cov = (c: string, t: string) => d.coverage.find((x) => x.company === c && x.type === t);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {TALLY_COMPANIES.map((c) => (
          <Link key={c.key || 'all'} href={link(c.key)} className={`rounded-full border px-3.5 py-1.5 ${(company ?? '') === c.key ? 'border-foreground bg-foreground text-background' : 'border-line bg-card hover:bg-subtle'}`}>
            {c.label}
          </Link>
        ))}
        <div className="ml-auto">
          <RangeTabs ranges={TALLY_RANGES} current={r.key} base="/tally" extra={{ company }} />
        </div>
      </div>
      <p className="-mt-1 px-1 text-xs text-muted">
        {r.label} · {fmtDay(d.range.from)} – {fmtDay(d.range.to)} · from uploaded Tally registers
        {lastData && lastData < d.range.to ? <span className="text-amber-600 dark:text-amber-400"> · sales uploaded up to {fmtDay(lastData)}{lastData < d.range.from ? ' – nothing uploaded for this period yet' : ''}</span> : null}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi title="Sales (before GST)" value={fmtINRShort(k.salesNet)} sub={<span className="text-xs text-muted">incl. GST {fmtINRShort(k.salesGross)} · {fmtInt(k.salesVouchers)} vouchers</span>} sources={['tally']} />
        <Kpi title="Purchases (before GST)" value={fmtINRShort(k.purchaseNet)} sub={<span className="text-xs text-muted">incl. GST {fmtINRShort(k.purchaseGross)}</span>} sources={['tally']} />
        <Kpi title="GST: output − input" value={fmtINRShort(k.outputTax - k.inputTax)} sub={<span className="text-xs text-muted">output {fmtINRShort(k.outputTax)} · input {fmtINRShort(k.inputTax)}</span>} />
        <Kpi title="Receipts / Payments" value={`${fmtINRShort(k.receipts)} / ${fmtINRShort(k.payments)}`} sub={<span className="text-xs text-muted">money in / money out (bank & cash)</span>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={d.bucket === 'day' ? 'Daily sales (before GST)' : 'Monthly sales (before GST)'} sources={['tally']}>
          <BarChart data={d.monthly.map((m) => ({ label: d.bucket === 'day' ? fmtDay(m.month) : month(m.month), value: m.sales, title: `${d.bucket === 'day' ? fmtDay(m.month) : month(m.month)} · Sales ${fmtINRShort(m.sales)} · Purchases ${fmtINRShort(m.purchases)} · Receipts ${fmtINRShort(m.receipts)} · Payments ${fmtINRShort(m.payments)}` }))} format={fmtINRShort} highlight="none" />
        </Card>
        <Card title="Sales by collection mode">
          <Donut center={fmtINRShort(d.collection.reduce((s, c) => s + c.amount, 0))} centerSub="sales incl. GST" format={fmtINRShort} items={d.collection.map((c) => ({ label: c.label, value: c.amount }))} />
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Top income ledgers">
          <HBars rows={d.topIncome.map((r) => ({ label: r.ledger, value: r.amount }))} format={fmtINR} limit={10} color="linear-gradient(90deg,#34d399,#a7f3d0)" />
        </Card>
        <Card title="Top purchase ledgers">
          <HBars rows={d.topPurchase.map((r) => ({ label: r.ledger, value: r.amount }))} format={fmtINR} limit={10} color="linear-gradient(90deg,#f59e0b,#fcd34d)" />
        </Card>
      </div>

      {!company && d.byCompany.length > 1 && (
        <Card title="By company">
          <HBars rows={d.byCompany.map((c) => ({ label: short(c.company), value: c.sales, sub: `purchases ${fmtINRShort(c.purchases)}` }))} format={fmtINR} sub />
        </Card>
      )}

      <Card title="Data available (last voucher date per register)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-2 pr-4">Register</th>
                {companies.map((c) => (
                  <th key={c} className="py-2 pr-4">{short(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {types.map((t) => (
                <tr key={t}>
                  <td className="py-2 pr-4 font-medium">{t}</td>
                  {companies.map((c) => {
                    const x = cov(c, t);
                    return (
                      <td key={c} className="py-2 pr-4 tabular-nums">
                        {x ? (
                          <>
                            {fmtDay(x.first)} – <span className="font-semibold">{fmtDay(x.last)}</span> <span className="text-xs text-muted">· {fmtInt(x.vouchers)}</span>
                          </>
                        ) : (
                          <span className="text-muted">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">Upload the next files starting from the day after the last date. Overlapping dates are fine – a re-uploaded period replaces the earlier data for that register.</p>
      </Card>
    </div>
  );
}
