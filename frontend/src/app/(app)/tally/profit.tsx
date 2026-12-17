import { apiGet, can, fmtINRShort, getMe } from '@/lib/api';
import { fmtDay } from '@/lib/dates';
import { Card } from '@/components/ui';
import { DetailTable } from '@/components/detail-table';
import { PageAi } from '@/components/page-ai';
import { ShopCostForm } from './shop-costs';
import { tallyRange } from './summary';

type Month = { company: string; month: string; sales: number; purchases: number; capex: number; expenses: number; unclear: number; profit: number; margin: number | null; missing: string[]; partial: boolean; byCategory: Record<string, number> };
type Profit = {
  range: { from: string; to: string };
  companies: { company: string; sales: number; purchases: number; capex: number; expenses: number; unclear: number; profit: number; margin: number | null; byCategory: Record<string, number>; months: number }[];
  months: Month[];
  topExpenses: { company: string; ledger: string; category: string | null; amount: number }[];
  unclear: { company: string; ledger: string; amount: number }[];
  note: string;
};
type Shops = {
  from: string;
  to: string;
  days: number;
  shops: { key: string; kind: 'F&B' | 'Retail'; name: string; property: string | null; sales: number; bills: number; cogsPct: number | null; monthly: number | null; cogs: number | null; fixed: number | null; tallyCost: number | null; cost: number | null; profit: number | null; margin: number | null; source: 'tally' | 'entered' | 'none' }[];
  totals: { sales: number; knownSales: number; cost: number; profit: number; withCosts: number };
  note: string;
};

const short = (c: string) => (c.startsWith('VGP Promoters') ? 'VGP Promoters (Park)' : c.startsWith('VGP Madras') ? 'Madras Canteen (F&B)' : c);
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const pl = (v: number) => <span className={v >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{v >= 0 ? `Profit ${fmtINRShort(v)}` : `Loss ${fmtINRShort(-v)}`}</span>;
const pct = (v: number | null) => (v == null ? '–' : `${(v * 100).toFixed(1)}%`);

/** Accounts: AI read, profit or loss per company and month, and profit by shop. */
export async function TallyProfit({ company, range }: { company?: string; range?: string }) {
  const r = tallyRange(range);
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(company ? { company } : {}) });
  const [p, s, me] = await Promise.all([apiGet<Profit>(`/tally/profit?${q}`), apiGet<Shops>(`/insights/shops?from=${r.from}&to=${r.to}`), getMe()]);
  const editCosts = can(me, 'notify') || can(me, 'settings');

  return (
    <div className="space-y-4">
      <PageAi page="tally" from={r.from} to={r.to} title="AI analysis of the accounts" />

      {p && p.companies.length > 0 && (
        <Card title="Profit or loss by company" right={<span className="text-xs text-muted">{fmtDay(p.range.from)} – {fmtDay(p.range.to)} · estimate</span>}>
          <div className="grid gap-3 md:grid-cols-2">
            {p.companies.map((c) => (
              <div key={c.company} className="rounded-2xl border border-line bg-subtle/50 p-4">
                <div className="text-sm text-muted">{short(c.company)}</div>
                <div className="mt-1 text-[26px] font-light tabular-nums">{pl(c.profit)}</div>
                <div className="mt-1 text-[12.5px] text-muted">
                  Revenue {fmtINRShort(c.sales)} · purchases {fmtINRShort(c.purchases)} · expenses {fmtINRShort(c.expenses)} · margin {pct(c.margin)}
                </div>
                <div className="mt-0.5 text-[12px] text-muted">
                  {c.months} complete month{c.months === 1 ? '' : 's'}
                  {c.capex > 0 ? ` · capital spend ${fmtINRShort(c.capex)} (assets, not counted as cost)` : ''}
                </div>
                <ul className="mt-3 space-y-1 text-[12.5px]">
                  {Object.entries(c.byCategory)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([k, v]) => (
                      <li key={k} className="flex justify-between gap-3">
                        <span className="text-muted">{k}</span>
                        <span className="tabular-nums">{fmtINRShort(v)}</span>
                      </li>
                    ))}
                </ul>
                {c.unclear > 0 && <p className="mt-2 text-[11.5px] text-amber-600 dark:text-amber-400">{fmtINRShort(c.unclear)} of payments could not be sorted by ledger name and are not counted (listed when expanded).</p>}
              </div>
            ))}
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px] tabular-nums">
              <thead className="text-left text-[11.5px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="border-b border-line pb-2 font-medium">Month</th>
                  <th className="border-b border-line pb-2 font-medium">Company</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Revenue</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Purchases</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Expenses</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Capital spend</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Profit / loss</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Margin</th>
                </tr>
              </thead>
              <tbody>
                {[...p.months].reverse().map((m) => (
                  <tr key={`${m.company}${m.month}`} className={`border-b border-line/60 ${m.partial ? 'opacity-55' : ''}`}>
                    <td className="py-2 pr-3">{monthName(m.month)}</td>
                    <td className="py-2 pr-3">
                      {short(m.company)}
                      {m.partial && <span className="block text-[11px] text-amber-600 dark:text-amber-400">incomplete month – not in the totals</span>}
                      {!m.partial && m.missing.length > 0 && <span className="block text-[11px] text-amber-600 dark:text-amber-400">no {m.missing.join(', ')} register uploaded</span>}
                    </td>
                    <td className="py-2 pr-3 text-right">{fmtINRShort(m.sales)}</td>
                    <td className="py-2 pr-3 text-right">{fmtINRShort(m.purchases)}</td>
                    <td className="py-2 pr-3 text-right">{fmtINRShort(m.expenses)}</td>
                    <td className="py-2 pr-3 text-right text-muted">{m.capex ? fmtINRShort(m.capex) : '–'}</td>
                    <td className="py-2 pr-3 text-right font-medium">{pl(m.profit)}</td>
                    <td className="py-2 text-right">{pct(m.margin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] text-muted">{p.note}</p>
          <DetailTable
            title="Biggest expense ledgers"
            columns={[{ label: 'Company' }, { label: 'Ledger' }, { label: 'Counted as' }, { label: 'Amount', num: true }]}
            rows={p.topExpenses.map((l) => [short(l.company), l.ledger, l.category ?? '–', fmtINRShort(l.amount)])}
          />
          <DetailTable
            title="Payments not counted (ledger name does not say what they are)"
            columns={[{ label: 'Company' }, { label: 'Ledger' }, { label: 'Amount', num: true }]}
            rows={p.unclear.map((l) => [short(l.company), l.ledger, fmtINRShort(l.amount)])}
            note="If any of these are expenses, ask the accountant to send the ledger groups from Tally; then they are counted automatically."
          />
        </Card>
      )}

      {s && s.shops.length > 0 && (
        <Card title="Profit by shop" right={<span className="text-xs text-muted">{fmtDay(s.from)} – {fmtDay(s.to)}</span>}>
          {s.totals.withCosts > 0 && (
            <p className="mb-3 text-sm">
              Shops with costs: sales {fmtINRShort(s.totals.knownSales)}, costs {fmtINRShort(s.totals.cost)}, <b>{pl(s.totals.profit)}</b>
              <span className="text-muted"> ({s.totals.withCosts} of {s.shops.length} shops)</span>
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px] tabular-nums">
              <thead className="text-left text-[11.5px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="border-b border-line pb-2 font-medium">Shop</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Sales</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Bills</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Costs</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Profit / loss</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Margin</th>
                  <th className="border-b border-line pb-2 text-right font-medium">Costs from</th>
                </tr>
              </thead>
              <tbody>
                {s.shops.map((x) => (
                  <tr key={x.key} className="border-b border-line/60">
                    <td className="py-2 pr-3">
                      {x.name} <span className="text-xs text-muted">· {x.kind}</span>
                    </td>
                    <td className="py-2 pr-3 text-right">{fmtINRShort(x.sales)}</td>
                    <td className="py-2 pr-3 text-right">{x.bills.toLocaleString('en-IN')}</td>
                    <td className="py-2 pr-3 text-right">{x.cost == null ? <span className="text-muted">not entered</span> : fmtINRShort(x.cost)}</td>
                    <td className="py-2 pr-3 text-right font-medium">{x.profit == null ? '–' : pl(x.profit)}</td>
                    <td className="py-2 pr-3 text-right">{pct(x.margin)}</td>
                    <td className="py-2 text-right text-xs text-muted">{x.source === 'tally' ? 'Tally cost centre' : x.source === 'entered' ? `${x.cogsPct ?? 0}% + ${fmtINRShort(x.monthly ?? 0)}/month` : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] text-muted">{s.note}</p>
          {editCosts && (
            <details className="mt-4 rounded-2xl border border-line p-4" open={s.totals.withCosts === 0}>
              <summary className="cursor-pointer text-sm font-medium">Enter shop costs</summary>
              <p className="mt-1 text-xs text-muted">For each shop: what goods cost as a share of sales (food, stock) and fixed costs per month (rent, salaries, power).</p>
              <ShopCostForm shops={s.shops.map((x) => ({ key: x.key, name: x.name, kind: x.kind, cogsPct: x.cogsPct, monthly: x.monthly }))} />
            </details>
          )}
        </Card>
      )}
    </div>
  );
}
