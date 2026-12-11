import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, toDbDate } from '../../common/ist-date';

const n = (v: unknown) => Number(v ?? 0) || 0;

/** Sales = net + tax (incl. tax, after discounts), same basis as F&B. */
const SALES = Prisma.sql`(s.net + s.tax)`;

@Injectable()
export class SemnoxQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
  ) {}

  private where(from: string, to: string, property?: string) {
    const parts = [Prisma.sql`s.business_date BETWEEN ${toDbDate(from)} AND ${toDbDate(to)}`];
    if (property) parts.push(Prisma.sql`s.property_code = ${property}`);
    return Prisma.sql`FROM semnox_sale s WHERE ${Prisma.join(parts, ' AND ')}`;
  }

  private async totals(from: string, to: string, property?: string) {
    const [t] = await this.prisma.$queryRaw<any[]>`
      SELECT COALESCE(SUM(${SALES}), 0) AS sales, COALESCE(SUM(s.net), 0) AS net, COALESCE(SUM(s.tax), 0) AS tax,
             COALESCE(SUM(s.discount), 0) AS discount, COALESCE(SUM(s.gross), 0) AS gross,
             COUNT(DISTINCT (s.property_code, s.trx_id))::int AS bills
      ${this.where(from, to, property)}`;
    const sales = n(t?.sales);
    const bills = n(t?.bills);
    return { sales, net: n(t?.net), tax: n(t?.tax), discount: n(t?.discount), gross: n(t?.gross), bills, avgBill: bills ? sales / bills : 0 };
  }

  async summary(f: { from: string; to: string; property?: string }) {
    const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
    const prevTo = addDays(f.from, -1);
    const prevFrom = addDays(prevTo, -(days - 1));
    const w = this.where(f.from, f.to, f.property);
    const [kpis, previous, daily, byProperty, byGroup, byPos, byHour, lastSync, sites] = await Promise.all([
      this.totals(f.from, f.to, f.property),
      this.totals(prevFrom, prevTo, f.property),
      this.prisma.$queryRaw<any[]>`SELECT to_char(s.business_date, 'YYYY-MM-DD') AS date, SUM(${SALES}) AS sales, COUNT(DISTINCT (s.property_code, s.trx_id))::int AS bills ${w} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`SELECT s.property_code AS code, SUM(${SALES}) AS sales, COUNT(DISTINCT s.trx_id)::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`SELECT s.major_group AS label, SUM(${SALES}) AS sales, COUNT(DISTINCT (s.property_code, s.trx_id))::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
      this.prisma.$queryRaw<any[]>`SELECT s.property_code || ' · ' || COALESCE(s.pos, '–') AS label, SUM(${SALES}) AS sales, COUNT(DISTINCT s.trx_id)::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
      this.prisma.$queryRaw<any[]>`SELECT EXTRACT(HOUR FROM s.trx_at AT TIME ZONE 'Asia/Kolkata')::int AS hour, SUM(${SALES}) AS sales, COUNT(DISTINCT (s.property_code, s.trx_id))::int AS bills ${w} GROUP BY 1 ORDER BY 1`,
      this.runs.lastSuccess('semnox'),
      this.prisma.$queryRaw<any[]>`SELECT property_code AS code, to_char(MAX(business_date), 'YYYY-MM-DD') AS "lastDate" FROM semnox_sale GROUP BY 1`,
    ]);
    const mix = (r: any) => ({ label: String(r.label), sales: n(r.sales), bills: n(r.bills) });
    return {
      range: { from: f.from, to: f.to },
      lastSyncedAt: lastSync?.finishedAt ?? null,
      sites,
      kpis,
      previous,
      daily: daily.map((r) => ({ date: r.date, sales: n(r.sales), bills: n(r.bills) })),
      byProperty: byProperty.map((r) => ({ code: r.code, sales: n(r.sales), bills: n(r.bills) })),
      byGroup: byGroup.map(mix),
      byPos: byPos.map(mix),
      byHour: byHour.map((r) => ({ hour: n(r.hour), sales: n(r.sales), bills: n(r.bills) })),
    };
  }
}
