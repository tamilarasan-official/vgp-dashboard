import { BadRequestException, Injectable } from '@nestjs/common';
import { dateRange, toDbDate } from '../common/ist-date';
import { AlertSettingsService } from '../core/alert-settings.service';
import { PetpoojaQueryService } from '../connectors/petpooja/petpooja.query.service';
import { RetailQueryService } from '../connectors/retail/retail.query.service';
import { PrismaService } from '../prisma/prisma.service';

/** Per shop: cost of goods as a share of sales, and fixed costs per month (rent, salaries, power…). */
export type ShopCost = { cogsPct: number; monthly: number };
const KEY = 'shopCosts';

/** Profit by F&B outlet and retail shop: sales from the tills, costs from Tally cost centres or entered by the owner. */
@Injectable()
export class ShopsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AlertSettingsService,
    private readonly fnb: PetpoojaQueryService,
    private readonly retail: RetailQueryService,
  ) {}

  async costs(): Promise<Record<string, ShopCost>> {
    return (await this.settings.state<Record<string, ShopCost>>(KEY)) ?? {};
  }

  async saveCosts(body: Record<string, unknown>) {
    const cur = await this.costs();
    for (const [k, v] of Object.entries(body ?? {})) {
      if (!/^(fnb|retail):.{1,120}$/.test(k)) continue;
      const o = v as Partial<ShopCost>;
      const cogsPct = Number(o?.cogsPct ?? 0);
      const monthly = Number(o?.monthly ?? 0);
      if (!Number.isFinite(cogsPct) || cogsPct < 0 || cogsPct > 100 || !Number.isFinite(monthly) || monthly < 0 || monthly > 1e9) throw new BadRequestException('Cost % must be 0–100 and monthly costs a positive amount');
      if (!cogsPct && !monthly) delete cur[k];
      else cur[k] = { cogsPct, monthly };
    }
    await this.settings.put(KEY, cur);
    return { ok: true };
  }

  /** Spend booked against each Tally cost centre in the period (debits in purchase, payment and journal vouchers). */
  private async costCentres(from: string, to: string) {
    const rows = await this.prisma.$queryRaw<{ name: string; spent: unknown }[]>`
      SELECT lower(trim(cc->>'name')) AS name, SUM(-(NULLIF(cc->>'amount', ''))::numeric) AS spent
      FROM tally_voucher_line l JOIN tally_voucher v ON v.id = l.voucher_id
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.cost_centres::jsonb) = 'array' THEN l.cost_centres::jsonb ELSE '[]'::jsonb END) cc
      WHERE v.date BETWEEN ${toDbDate(from)} AND ${toDbDate(to)} AND v.is_cancelled = false AND v.is_deleted = false AND v.is_optional = false
        AND v.voucher_type IN ('Purchase', 'Payment', 'Journal') AND l.amount < 0
      GROUP BY 1`.catch(() => [] as { name: string; spent: unknown }[]);
    return new Map(rows.filter((r) => r.name).map((r) => [r.name, Number(r.spent) || 0]));
  }

  async list(from: string, to: string) {
    const days = dateRange(from, to).length;
    if (days > 400) throw new BadRequestException('The longest period is 400 days');
    const [f, r, costs, centres] = await Promise.all([
      this.fnb.summary({ from, to }).catch(() => null),
      this.retail.summary({ from, to }).catch(() => null),
      this.costs(),
      this.costCentres(from, to),
    ]);
    const tallyFor = (name: string) => {
      const n = name.toLowerCase().trim();
      for (const [cc, v] of centres) if (cc === n || (cc.length >= 4 && (n.includes(cc) || cc.includes(n)))) return v;
      return null;
    };
    const build = (key: string, kind: 'F&B' | 'Retail', name: string, property: string | null, sales: number, bills: number) => {
      const c = costs[key];
      const cogs = c ? (sales * c.cogsPct) / 100 : null;
      const fixed = c ? (c.monthly * days) / 30.44 : null;
      const tally = tallyFor(name);
      const cost = tally != null ? tally : c ? (cogs ?? 0) + (fixed ?? 0) : null;
      const profit = cost == null ? null : sales - cost;
      return {
        key, kind, name, property, sales, bills,
        cogsPct: c?.cogsPct ?? null, monthly: c?.monthly ?? null,
        cogs, fixed, tallyCost: tally,
        cost, profit, margin: profit == null || !sales ? null : profit / sales,
        source: tally != null ? 'tally' : c ? 'entered' : 'none',
      };
    };
    const shops = [
      ...(f?.byOutlet ?? []).map((o) => build(`fnb:${o.restId}`, 'F&B', o.name, o.propertyCode, o.sales, o.bills)),
      ...(r?.byShop ?? []).map((s) => build(`retail:${s.label}`, 'Retail', s.label, 'WW', s.sales, s.bills)),
    ].sort((a, b) => b.sales - a.sales);
    const known = shops.filter((s) => s.profit != null);
    return {
      from, to, days,
      shops,
      totals: {
        sales: shops.reduce((s, x) => s + x.sales, 0),
        knownSales: known.reduce((s, x) => s + x.sales, 0),
        cost: known.reduce((s, x) => s + (x.cost ?? 0), 0),
        profit: known.reduce((s, x) => s + (x.profit ?? 0), 0),
        withCosts: known.length,
      },
      note: 'Sales are till figures as on the dashboard (incl. GST). Costs come from Tally cost centres where the accountant tags them, otherwise from the cost % and monthly costs entered here (spread over the days of the period).',
    };
  }
}

