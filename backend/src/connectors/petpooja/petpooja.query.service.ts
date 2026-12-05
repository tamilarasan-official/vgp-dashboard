import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, toDbDate } from '../../common/ist-date';

const n = (v: unknown) => Number(v ?? 0) || 0;
const CANCELLED = Prisma.sql`o.status ILIKE 'cancel%'`;
const IST = Prisma.sql`(o.created_on AT TIME ZONE 'Asia/Kolkata')`;

export interface FnbFilter {
  from: string;
  to: string;
  property?: string; // WW / IR / VEL / FLY / OUT / UNASSIGNED
  outlet?: string; // rest_id
}

@Injectable()
export class PetpoojaQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
  ) {}

  private where(f: FnbFilter, from = f.from, to = f.to) {
    const parts = [Prisma.sql`o.order_date BETWEEN ${toDbDate(from)} AND ${toDbDate(to)}`];
    if (f.property === 'UNASSIGNED') parts.push(Prisma.sql`ot.property_code IS NULL`);
    else if (f.property) parts.push(Prisma.sql`ot.property_code = ${f.property}`);
    if (f.outlet) parts.push(Prisma.sql`o.rest_id = ${f.outlet}`);
    return Prisma.sql`FROM pp_order o JOIN pp_outlet ot ON ot.rest_id = o.rest_id WHERE ${Prisma.join(parts, ' AND ')}`;
  }

  private async totals(f: FnbFilter, from: string, to: string) {
    const [t] = await this.prisma.$queryRaw<any[]>`
      SELECT
        COALESCE(SUM(o.total) FILTER (WHERE NOT ${CANCELLED}), 0) AS sales,
        COALESCE(SUM(o.core_total) FILTER (WHERE NOT ${CANCELLED}), 0) AS core,
        COALESCE(SUM(o.discount_total) FILTER (WHERE NOT ${CANCELLED}), 0) AS discount,
        COALESCE(SUM(o.tax_total) FILTER (WHERE NOT ${CANCELLED}), 0) AS tax,
        COALESCE(SUM(o.service_charge + o.delivery_charges + o.container_charges) FILTER (WHERE NOT ${CANCELLED}), 0) AS charges,
        COUNT(*) FILTER (WHERE NOT ${CANCELLED}) AS bills,
        COALESCE(SUM(o.persons) FILTER (WHERE NOT ${CANCELLED}), 0) AS persons,
        COUNT(*) FILTER (WHERE ${CANCELLED}) AS cancelled,
        COALESCE(SUM(o.total) FILTER (WHERE ${CANCELLED}), 0) AS cancelled_value,
        COUNT(*) FILTER (WHERE NOT ${CANCELLED} AND (o.comp_reason IS NOT NULL OR o.waived_off > 0)) AS complimentary
      ${this.where(f, from, to)}`;
    const sales = n(t.sales);
    const bills = n(t.bills);
    return {
      sales,
      netOfTax: sales - n(t.tax),
      core: n(t.core),
      discount: n(t.discount),
      tax: n(t.tax),
      charges: n(t.charges),
      bills,
      avgBill: bills ? sales / bills : 0,
      persons: n(t.persons),
      cancelled: n(t.cancelled),
      cancelledValue: n(t.cancelled_value),
      complimentary: n(t.complimentary),
    };
  }

  async summary(f: FnbFilter) {
    const w = this.where(f);
    const days = Math.round((toDbDate(f.to).getTime() - toDbDate(f.from).getTime()) / 86_400_000) + 1;
    const prevTo = addDays(f.from, -1);
    const prevFrom = addDays(prevTo, -(days - 1));
    const ok = Prisma.sql`AND NOT ${CANCELLED}`;

    const [kpis, prev, daily, byHour, byOutlet, byOrderType, byOrderFrom, byPayment, topItems, topCategories, outlets, lastSync] = await Promise.all([
      this.totals(f, f.from, f.to),
      this.totals(f, prevFrom, prevTo),
      this.prisma.$queryRaw<any[]>`SELECT to_char(o.order_date, 'YYYY-MM-DD') AS date, SUM(o.total) AS sales, COUNT(*) AS bills ${w} ${ok} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`SELECT EXTRACT(HOUR FROM ${IST})::int AS hour, SUM(o.total) AS sales, COUNT(*) AS bills ${w} ${ok} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`
        SELECT ot.rest_id, ot.name, ot.property_code, SUM(o.total) FILTER (WHERE NOT ${CANCELLED}) AS sales,
               COUNT(*) FILTER (WHERE NOT ${CANCELLED}) AS bills, COUNT(*) FILTER (WHERE ${CANCELLED}) AS cancelled
        ${w} GROUP BY 1, 2, 3 ORDER BY 4 DESC NULLS LAST`,
      this.prisma.$queryRaw<any[]>`SELECT COALESCE(o.order_type, 'Other') AS label, SUM(o.total) AS sales, COUNT(*) AS bills ${w} ${ok} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`SELECT COALESCE(o.order_from, 'Other') AS label, SUM(o.total) AS sales, COUNT(*) AS bills ${w} ${ok} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`
        SELECT p.mode AS label, SUM(p.amount) AS sales, COUNT(DISTINCT o.id) AS bills
        FROM pp_order_payment p JOIN pp_order o ON o.id = p.order_pk JOIN pp_outlet ot ON ot.rest_id = o.rest_id
        WHERE o.id IN (SELECT o.id ${w}) ${ok} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`
        SELECT i.name, MAX(i.category_name) AS category, SUM(i.quantity) AS qty, SUM(i.total) AS sales
        FROM pp_order_item i JOIN pp_order o ON o.id = i.order_pk JOIN pp_outlet ot ON ot.rest_id = o.rest_id
        WHERE o.id IN (SELECT o.id ${w}) ${ok} GROUP BY 1 ORDER BY 4 DESC LIMIT 15`,
      this.prisma.$queryRaw<any[]>`
        SELECT COALESCE(i.category_name, 'Other') AS label, SUM(i.quantity) AS qty, SUM(i.total) AS sales
        FROM pp_order_item i JOIN pp_order o ON o.id = i.order_pk JOIN pp_outlet ot ON ot.rest_id = o.rest_id
        WHERE o.id IN (SELECT o.id ${w}) ${ok} GROUP BY 1 ORDER BY 3 DESC LIMIT 12`,
      this.prisma.ppOutlet.findMany({ orderBy: { name: 'asc' }, select: { restId: true, name: true, propertyCode: true, active: true } }),
      this.runs.lastSuccess('petpooja'),
    ]);

    const byProperty = new Map<string, { code: string; sales: number; bills: number }>();
    for (const r of byOutlet) {
      const code = r.property_code ?? 'UNASSIGNED';
      const cur = byProperty.get(code) ?? { code, sales: 0, bills: 0 };
      cur.sales += n(r.sales);
      cur.bills += n(r.bills);
      byProperty.set(code, cur);
    }
    const mix = (rows: any[]) => rows.map((r) => ({ label: String(r.label), sales: n(r.sales), bills: n(r.bills) }));

    return {
      range: { from: f.from, to: f.to },
      previousRange: { from: prevFrom, to: prevTo },
      filter: { property: f.property ?? null, outlet: f.outlet ?? null },
      lastSyncedAt: lastSync?.finishedAt ?? null,
      kpis,
      previous: prev,
      daily: daily.map((r) => ({ date: r.date, sales: n(r.sales), bills: n(r.bills) })),
      byHour: byHour.map((r) => ({ hour: n(r.hour), sales: n(r.sales), bills: n(r.bills) })),
      byOutlet: byOutlet.map((r) => ({
        restId: r.rest_id,
        name: r.name,
        propertyCode: r.property_code,
        sales: n(r.sales),
        bills: n(r.bills),
        avgBill: n(r.bills) ? n(r.sales) / n(r.bills) : 0,
        cancelled: n(r.cancelled),
      })),
      byProperty: [...byProperty.values()].sort((a, b) => b.sales - a.sales),
      byOrderType: mix(byOrderType),
      byOrderFrom: mix(byOrderFrom),
      byPayment: mix(byPayment),
      topItems: topItems.map((r) => ({ name: r.name, category: r.category, qty: n(r.qty), sales: n(r.sales) })),
      topCategories: topCategories.map((r) => ({ label: r.label, qty: n(r.qty), sales: n(r.sales) })),
      outlets,
    };
  }
}
