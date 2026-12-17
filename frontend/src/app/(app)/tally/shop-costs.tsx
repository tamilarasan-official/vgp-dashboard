'use client';

import { useActionState } from 'react';
import { saveShopCosts, type CostState } from './actions';

type Shop = { key: string; name: string; kind: string; cogsPct: number | null; monthly: number | null };
const field = 'w-24 rounded-lg border border-line bg-background px-2 py-1.5 text-right text-sm tabular-nums outline-none focus:border-accent';

/** Owner / admin enters, per shop, the cost of goods as % of sales and the fixed costs per month. */
export function ShopCostForm({ shops }: { shops: Shop[] }) {
  const [state, action, pending] = useActionState<CostState, FormData>(saveShopCosts, {});
  return (
    <form action={action} className="mt-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead className="text-left text-[11.5px] uppercase tracking-wide text-muted">
            <tr>
              <th className="border-b border-line pb-2 font-medium">Shop</th>
              <th className="border-b border-line pb-2 text-right font-medium">Cost of goods, % of sales</th>
              <th className="border-b border-line pb-2 text-right font-medium">Fixed costs per month (₹)</th>
            </tr>
          </thead>
          <tbody>
            {shops.map((s) => (
              <tr key={s.key} className="border-b border-line/60">
                <td className="py-1.5 pr-3">
                  <input type="hidden" name="key" value={s.key} />
                  {s.name} <span className="text-xs text-muted">· {s.kind}</span>
                </td>
                <td className="py-1.5 text-right">
                  <input name={`cogs:${s.key}`} defaultValue={s.cogsPct ?? ''} inputMode="decimal" placeholder="e.g. 35" className={field} aria-label={`${s.name} cost of goods %`} />
                </td>
                <td className="py-1.5 text-right">
                  <input name={`monthly:${s.key}`} defaultValue={s.monthly ?? ''} inputMode="numeric" placeholder="rent + salaries" className={`${field} w-32`} aria-label={`${s.name} fixed costs per month`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-60">
          {pending ? 'Saving…' : 'Save costs'}
        </button>
        {state.ok && <span className="text-sm text-emerald-600 dark:text-emerald-400">{state.ok}</span>}
        {state.error && <span className="text-sm text-rose-600 dark:text-rose-400">{state.error}</span>}
        <span className="text-xs text-muted">Leave both empty for a shop to clear it. Fixed costs are spread over the days of the period shown.</span>
      </div>
    </form>
  );
}
