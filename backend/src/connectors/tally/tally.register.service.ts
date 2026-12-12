import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { toDbDate } from '../../common/ist-date';
import { Register } from './tally.register';

/** Lines that are tax / rounding, not income or cost. */
const TAX = Prisma.sql`(l.ledger_name ~* '(gst|cess|tcs|tds|round ?off)')`;
const LIVE = Prisma.sql`v.is_cancelled = false AND v.is_deleted = false AND v.is_optional = false`;
const n = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

@Injectable()
export class TallyRegisterService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Store one register file. Everything this company already has for these voucher types inside the
   * file's period is replaced, so a re-upload (or an overlapping upload) never double-counts and
   * picks up edits and deletions made in Tally.
   */
  async import(reg: Register) {
    const company = await this.prisma.tallyCompany.upsert({ where: { name: reg.company }, create: { name: reg.company }, update: {} });
    const types = [...new Set([reg.register, ...reg.vouchers.map((v) => v.voucherType)])];
    const from = toDbDate(reg.from);
    const to = toDbDate(reg.to);
    const lines = await this.prisma.$transaction(
      async (tx) => {
        await tx.tallyVoucher.deleteMany({ where: { companyId: company.id, guid: { startsWith: 'xl:' }, voucherType: { in: types }, date: { gte: from, lte: to } } });
        for (let i = 0; i < reg.vouchers.length; i += 5000) {
          await tx.tallyVoucher.createMany({
            data: reg.vouchers.slice(i, i + 5000).map((v) => ({
              companyId: company.id,
              guid: v.key,
              alterId: 0n,
              date: toDbDate(v.date),
              voucherType: v.voucherType,
              voucherNumber: v.voucherNumber,
              partyLedger: v.partyLedger,
              isCancelled: v.isCancelled,
            })),
            skipDuplicates: true,
          });
        }
        const ids = await tx.tallyVoucher.findMany({ where: { companyId: company.id, guid: { in: reg.vouchers.map((v) => v.key) } }, select: { id: true, guid: true } });
        const idOf = new Map(ids.map((r) => [r.guid, r.id]));
        const rows: Prisma.TallyVoucherLineCreateManyInput[] = [];
        for (const v of reg.vouchers) {
          const voucherId = idOf.get(v.key);
          if (voucherId) v.lines.forEach((l, i) => rows.push({ voucherId, lineNo: i + 1, ledgerName: l.ledgerName, amount: new Prisma.Decimal(l.amount.toFixed(2)), isDeemedPositive: l.amount < 0 }));
        }
        for (let i = 0; i < rows.length; i += 5000) await tx.tallyVoucherLine.createMany({ data: rows.slice(i, i + 5000) });
        await tx.tallyCompany.update({ where: { id: company.id }, data: { lastVoucherSync: new Date() } });
        return rows.length;
      },
      { timeout: 300_000, maxWait: 20_000 },
    );
    await this.prisma.sourceSystem.updateMany({ where: { code: 'tally' }, data: { status: 'live' } });
    return { company: reg.company, register: reg.register, from: reg.from, to: reg.to, vouchers: reg.vouchers.length, lines };
  }

  /** Dashboard figures from the uploaded registers (works without the ledger/group masters). */
  async summary(from: string, to: string, company?: string) {
    const f = toDbDate(from);
    const t = toDbDate(to);
    const co = company ? Prisma.sql`AND c.name = ${company}` : Prisma.empty;
    const base = Prisma.sql`FROM tally_voucher_line l JOIN tally_voucher v ON v.id = l.voucher_id JOIN tally_company c ON c.id = v.company_id
      WHERE v.date BETWEEN ${f} AND ${t} AND ${LIVE} ${co}`;

    const days = Math.round((t.getTime() - f.getTime()) / 86_400_000) + 1;
    const bucket = days <= 62 ? Prisma.sql`to_char(v.date, 'YYYY-MM-DD')` : Prisma.sql`to_char(v.date, 'YYYY-MM')`;
    const [kpiRows, monthly, byCompany, topIncome, topPurchase, collection, coverage] = await Promise.all([
      this.prisma.$queryRaw<any[]>`
        SELECT
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 THEN l.amount WHEN v.voucher_type = 'Credit Note' AND l.amount < 0 THEN l.amount ELSE 0 END) AS sales_gross,
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 AND NOT ${TAX} THEN l.amount WHEN v.voucher_type = 'Credit Note' AND l.amount < 0 AND NOT ${TAX} THEN l.amount ELSE 0 END) AS sales_net,
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 AND l.ledger_name ~* 'gst|cess' THEN l.amount ELSE 0 END) AS output_tax,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 THEN -l.amount ELSE 0 END) AS purchase_gross,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX} THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 AND NOT ${TAX} THEN -l.amount ELSE 0 END) AS purchase_net,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND l.ledger_name ~* 'gst|cess' THEN -l.amount ELSE 0 END) AS input_tax,
          SUM(CASE WHEN v.voucher_type = 'Receipt' AND l.amount > 0 THEN l.amount ELSE 0 END) AS receipts,
          SUM(CASE WHEN v.voucher_type = 'Payment' AND l.amount < 0 THEN -l.amount ELSE 0 END) AS payments,
          COUNT(DISTINCT v.id) FILTER (WHERE v.voucher_type = 'Sales')::int AS sales_vouchers
        ${base}`,
      this.prisma.$queryRaw<any[]>`
        SELECT ${bucket} AS month,
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 AND NOT ${TAX} THEN l.amount WHEN v.voucher_type = 'Credit Note' AND l.amount < 0 AND NOT ${TAX} THEN l.amount ELSE 0 END) AS sales,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX} THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 AND NOT ${TAX} THEN -l.amount ELSE 0 END) AS purchases,
          SUM(CASE WHEN v.voucher_type = 'Receipt' AND l.amount > 0 THEN l.amount ELSE 0 END) AS receipts,
          SUM(CASE WHEN v.voucher_type = 'Payment' AND l.amount < 0 THEN -l.amount ELSE 0 END) AS payments
        ${base} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`
        SELECT c.name AS company,
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 AND NOT ${TAX} THEN l.amount WHEN v.voucher_type = 'Credit Note' AND l.amount < 0 AND NOT ${TAX} THEN l.amount ELSE 0 END) AS sales,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX} THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 AND NOT ${TAX} THEN -l.amount ELSE 0 END) AS purchases
        ${base} GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`
        SELECT l.ledger_name AS ledger, SUM(l.amount) AS amount ${base} AND v.voucher_type = 'Sales' AND l.amount > 0 AND NOT ${TAX}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      this.prisma.$queryRaw<any[]>`
        SELECT l.ledger_name AS ledger, SUM(-l.amount) AS amount ${base} AND v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      this.prisma.$queryRaw<any[]>`
        SELECT CASE WHEN v.party_ledger ~* '^cash' THEN 'Cash' WHEN v.party_ledger ~* '^upi' THEN 'UPI' WHEN v.party_ledger ~* '^card' THEN 'Card'
                    WHEN v.party_ledger ~* 'online' THEN 'Online' ELSE 'Credit / other' END AS label,
               SUM(-l.amount) AS amount
        ${base} AND v.voucher_type = 'Sales' AND l.ledger_name = v.party_ledger AND l.amount < 0 GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<any[]>`
        SELECT c.name AS company, v.voucher_type AS type, to_char(MIN(v.date), 'YYYY-MM-DD') AS first, to_char(MAX(v.date), 'YYYY-MM-DD') AS last, COUNT(*)::int AS vouchers
        FROM tally_voucher v JOIN tally_company c ON c.id = v.company_id WHERE v.is_deleted = false ${co} GROUP BY 1, 2 ORDER BY 1, 2`,
    ]);
    const k = kpiRows[0] ?? {};
    return {
      range: { from, to },
      empty: !coverage.length,
      kpis: {
        salesGross: n(k.sales_gross),
        salesNet: n(k.sales_net),
        outputTax: n(k.output_tax),
        purchaseGross: n(k.purchase_gross),
        purchaseNet: n(k.purchase_net),
        inputTax: n(k.input_tax),
        receipts: n(k.receipts),
        payments: n(k.payments),
        salesVouchers: Number(k.sales_vouchers ?? 0),
      },
      bucket: days <= 62 ? 'day' : 'month',
      monthly: monthly.map((m) => ({ month: m.month, sales: n(m.sales), purchases: n(m.purchases), receipts: n(m.receipts), payments: n(m.payments) })),
      byCompany: byCompany.map((r) => ({ company: r.company, sales: n(r.sales), purchases: n(r.purchases) })),
      topIncome: topIncome.map((r) => ({ ledger: r.ledger, amount: n(r.amount) })),
      topPurchase: topPurchase.map((r) => ({ ledger: r.ledger, amount: n(r.amount) })),
      collection: collection.map((r) => ({ label: r.label, amount: n(r.amount) })),
      coverage: coverage.map((r) => ({ company: r.company, type: r.type, first: r.first, last: r.last, vouchers: r.vouchers })),
    };
  }
}
