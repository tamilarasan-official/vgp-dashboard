import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, toDbDate } from '../../common/ist-date';

const n = (v: unknown) => Number(v ?? 0) || 0;
const VALID = Prisma.sql`COALESCE(r.status, '') !~* '(cancel|void|delete|draft)'`;

@Injectable()
export class RetailQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
  ) {}

  private where(from: string, to: string, shop?: string) {
    const parts = [Prisma.sql`r.business_date BETWEEN ${toDbDate(from)} AND ${toDbDate(to)}`, VALID];
    if (shop) parts.push(Prisma.sql`r.shop = ${shop}`);
    return Prisma.sql`FROM retail_invoice r WHERE ${Prisma.join(parts, ' AND ')}`;
  }

  private async totals(from: string, to: string, shop?: string) {
    const [t] = await this.prisma.$queryRaw<any[]>`
      SELECT COALESCE(SUM(r.total), 0) AS sales, COALESCE(SUM(r.tax), 0) AS tax, COALESCE(SUM(r.discount), 0) AS discount, COUNT(*)::int AS bills
      ${this.where(from, to, shop)}`;
    const sales = n(t?.sales);
    const bills = n(t?.bills);
    return { sales, tax: n(t?.tax), discount: n(t?.discount), bills, avgBill: bills ? sales / bills : 0 };
  }

  async summary(f: { from: string; to: string; shop?: string }) {
    const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
    const prevTo = addDays(f.from, -1);
    const prevFrom = addDays(prevTo, -(days - 1));
    const w = this.where(f.from, f.to, f.shop);
    const [kpis, previous, daily, byShop, byPayment, byProperty, shops, lastSync] = await Promise.all([
      this.totals(f.from, f.to, f.shop),
      this.totals(prevFrom, prevTo, f.shop),
      this.prisma.$queryRaw<any[]>`SELECT to_char(r.business_date, 'YYYY-MM-DD') AS date, SUM(r.total) AS sales, COUNT(*)::int AS bills ${w} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`SELECT r.shop AS label, SUM(r.total) AS sales, COUNT(*)::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`SELECT COALESCE(NULLIF(r.payment_mode, ''), 'other') AS label, SUM(r.total) AS sales, COUNT(*)::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`SELECT r.property_code AS code, SUM(r.total) AS sales, COUNT(*)::int AS bills ${w} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`SELECT DISTINCT shop FROM retail_invoice ORDER BY 1`,
      this.runs.lastSuccess('petpooja_retail'),
    ]);
    const mix = (r: any) => ({ label: String(r.label), sales: n(r.sales), bills: n(r.bills) });
    return {
      range: { from: f.from, to: f.to },
      lastSyncedAt: lastSync?.finishedAt ?? null,
      shops: shops.map((s) => String(s.shop)),
      kpis,
      previous,
      daily: daily.map((r) => ({ date: r.date, sales: n(r.sales), bills: n(r.bills) })),
      byShop: byShop.map(mix),
      byPayment: byPayment.map(mix),
      byProperty: byProperty.map((r) => ({ code: r.code, sales: n(r.sales), bills: n(r.bills) })),
    };
  }
}
