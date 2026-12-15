import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, dateRange, toDbDate } from '../common/ist-date';

export const LINES = [
  { key: 'tickets_ww', label: 'Tickets – Wonder World', perm: 'tickets', watch: 'semnox:WW' },
  { key: 'tickets_ir', label: 'Tickets – Ice Rink', perm: 'tickets', watch: 'semnox:IR' },
  { key: 'velocity', label: 'Velocity Arcade', perm: 'velocity', watch: 'funsquare' },
  { key: 'fnb', label: 'Food & Beverage', perm: 'fnb', watch: 'petpooja' },
  { key: 'retail', label: 'Retail', perm: 'retail', watch: 'petpooja_retail' },
] as const;
export type Line = (typeof LINES)[number]['key'];
export type DayRow = { date: string; total: number } & Record<Line, number>;

/** Daily revenue by business line, on the same basis as the Overview page (incl. tax, excl. cancelled). */
@Injectable()
export class RevenueService {
  constructor(private readonly prisma: PrismaService) {}

  async daily(from: string, to: string): Promise<DayRow[]> {
    const f = toDbDate(from);
    const t = toDbDate(to);
    const rows = await this.prisma.$queryRaw<{ date: string; line: Line; sales: unknown }[]>`
      SELECT to_char(d, 'YYYY-MM-DD') AS date, line, SUM(v) AS sales FROM (
        SELECT business_date AS d, 'tickets_' || lower(property_code) AS line, net + tax AS v FROM semnox_sale WHERE business_date BETWEEN ${f}::date AND ${t}::date
        UNION ALL
        SELECT s.business_date, 'velocity', s.grand_total FROM fs_daily_stat s JOIN property p ON p.id = s.property_id
          WHERE p.code = ${process.env.FUNSQUARE_PROPERTY_CODE || 'VEL'} AND s.business_date BETWEEN ${f}::date AND ${t}::date
        UNION ALL
        SELECT order_date, 'fnb', total FROM pp_order WHERE order_date BETWEEN ${f}::date AND ${t}::date AND status NOT ILIKE 'cancel%'
        UNION ALL
        SELECT business_date, 'retail', total FROM retail_invoice WHERE business_date BETWEEN ${f}::date AND ${t}::date AND COALESCE(status, '') !~* '(cancel|void|delete|draft)'
      ) x GROUP BY 1, 2`;
    const map = new Map(dateRange(from, to).map((date) => [date, { date, total: 0, tickets_ww: 0, tickets_ir: 0, velocity: 0, fnb: 0, retail: 0 } as DayRow]));
    for (const r of rows) {
      const d = map.get(r.date);
      if (!d || !(r.line in d)) continue;
      d[r.line] += Number(r.sales);
      d.total += Number(r.sales);
    }
    return [...map.values()];
  }

  /** First and last day each line has sales. */
  async coverage(): Promise<Record<Line, { first: string; last: string } | null>> {
    const rows = await this.prisma.$queryRaw<{ line: Line; first: string | null; last: string | null }[]>`
      SELECT line, to_char(MIN(d), 'YYYY-MM-DD') AS first, to_char(MAX(d), 'YYYY-MM-DD') AS last FROM (
        SELECT 'tickets_' || lower(property_code) AS line, business_date AS d FROM semnox_sale
        UNION ALL SELECT 'velocity', business_date FROM fs_daily_stat WHERE grand_total > 0
        UNION ALL SELECT 'fnb', order_date FROM pp_order
        UNION ALL SELECT 'retail', business_date FROM retail_invoice) x GROUP BY 1`;
    const out = Object.fromEntries(LINES.map((l) => [l.key, null])) as Record<Line, { first: string; last: string } | null>;
    for (const r of rows) if (r.line in out && r.first && r.last) out[r.line] = { first: r.first, last: r.last };
    return out;
  }

  /** Totals per line for a period and the same number of days before it. */
  async compare(from: string, to: string) {
    const days = dateRange(from, to).length;
    const prevTo = addDays(from, -1);
    const prevFrom = addDays(from, -days);
    const [cur, prev, cov] = await Promise.all([this.daily(from, to), this.daily(prevFrom, prevTo), this.coverage()]);
    const sum = (rows: DayRow[], k: Line | 'total') => rows.reduce((s, r) => s + r[k], 0);
    return {
      from, to, prevFrom, prevTo,
      total: sum(cur, 'total'),
      prevTotal: sum(prev, 'total'),
      lines: LINES.map((l) => ({
        key: l.key,
        label: l.label,
        sales: sum(cur, l.key),
        prev: sum(prev, l.key),
        // The earlier period is only a fair comparison when the history covers all of it.
        comparable: !!cov[l.key] && cov[l.key]!.first <= prevFrom,
      })),
      daily: cur,
    };
  }
}
