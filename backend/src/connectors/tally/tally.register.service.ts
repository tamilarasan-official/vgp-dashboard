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

  /**
   * Profit or loss per company and month, estimated from the uploaded registers (no ledger groups needed):
   * revenue = net sales, costs = net purchases + expense ledgers debited in Payment and Journal vouchers.
   * Supplier settlements, bank / cash / card ledgers and tax lines are left out; unclear ledgers are listed, not counted.
   */
  async profit(from: string, to: string, company?: string) {
    const f = toDbDate(from);
    const t = toDbDate(to);
    const co = company ? Prisma.sql`AND c.name = ${company}` : Prisma.empty;
    const base = Prisma.sql`FROM tally_voucher_line l JOIN tally_voucher v ON v.id = l.voucher_id JOIN tally_company c ON c.id = v.company_id
      WHERE v.date BETWEEN ${f} AND ${t} AND ${LIVE} ${co}`;
    // Asset purchases (building, rides, machines, fit-out) are investments, not running costs.
    const CAPEX = Prisma.sql`(l.ledger_name ~* '(fabrication|erection|construction|civil|building|machinery|plant|equipment|furniture|fixture|asset|capital|vehicle|computer|ride (purchase|installation)|installation|interior|land)')`;
    const MONEY = Prisma.sql`(l.ledger_name ~* '(bank|cash|petty|upi|card|paytm|phonepe|gpay|razorpay|hdfc|icici|sbi|axis|kotak|indusind|federal|canara|iob|indian bank|yes bank|suspense)')`;
    const [sales, lines, coverage] = await Promise.all([
      this.prisma.$queryRaw<any[]>`
        SELECT c.name AS company, to_char(v.date, 'YYYY-MM') AS month,
          SUM(CASE WHEN v.voucher_type = 'Sales' AND l.amount > 0 AND NOT ${TAX} THEN l.amount WHEN v.voucher_type = 'Credit Note' AND l.amount < 0 AND NOT ${TAX} THEN l.amount ELSE 0 END) AS sales,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX} AND NOT ${CAPEX} THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 AND NOT ${TAX} AND NOT ${CAPEX} THEN -l.amount ELSE 0 END) AS purchases,
          SUM(CASE WHEN v.voucher_type = 'Purchase' AND l.amount < 0 AND NOT ${TAX} AND ${CAPEX} THEN -l.amount WHEN v.voucher_type = 'Debit Note' AND l.amount > 0 AND NOT ${TAX} AND ${CAPEX} THEN -l.amount ELSE 0 END) AS capex,
          MAX(v.date) FILTER (WHERE v.voucher_type = 'Sales') AS last_sale
        ${base} GROUP BY 1, 2 ORDER BY 1, 2`,
      this.prisma.$queryRaw<any[]>`
        SELECT c.name AS company, to_char(v.date, 'YYYY-MM') AS month, l.ledger_name AS ledger, v.voucher_type AS type, SUM(-l.amount) AS amount
        ${base} AND v.voucher_type IN ('Payment', 'Journal') AND l.amount < 0 AND NOT ${TAX} AND NOT ${MONEY}
          AND (l.ledger_name ~* '(salar|wage).*(payable|outstanding)|(payable|outstanding).*(salar|wage)'
               OR l.ledger_name !~* '(payable|outstanding|provision|advance|deposit|loan|capital|drawings|director|partner|creditor|debtor|receivable|prepaid|suspense|reserve|investment|asset|fabrication|erection|construction)')
          AND l.ledger_name NOT IN (SELECT DISTINCT v2.party_ledger FROM tally_voucher v2 WHERE v2.company_id = v.company_id AND v2.voucher_type IN ('Purchase', 'Debit Note', 'Sales') AND v2.party_ledger IS NOT NULL)
        GROUP BY 1, 2, 3, 4`,
      this.prisma.$queryRaw<any[]>`
        SELECT c.name AS company, to_char(v.date, 'YYYY-MM') AS month, array_agg(DISTINCT v.voucher_type) AS types
        FROM tally_voucher v JOIN tally_company c ON c.id = v.company_id WHERE v.date BETWEEN ${f} AND ${t} AND ${LIVE} ${co} GROUP BY 1, 2`,
    ]);
    const n = (v: unknown) => Number(v ?? 0);
    type Row = { company: string; month: string; sales: number; purchases: number; capex: number; expenses: number; byCategory: Record<string, number>; unclear: number; types: string[]; lastSale: string | null };
    const map = new Map<string, Row>();
    const get = (company: string, month: string) => {
      const k = `${company}|${month}`;
      let r = map.get(k);
      if (!r) map.set(k, (r = { company, month, sales: 0, purchases: 0, capex: 0, expenses: 0, byCategory: {}, unclear: 0, types: [], lastSale: null }));
      return r;
    };
    for (const r of sales) Object.assign(get(r.company, r.month), { sales: n(r.sales), purchases: n(r.purchases), capex: n(r.capex), lastSale: r.last_sale ? new Date(r.last_sale).toISOString().slice(0, 10) : null });
    for (const r of coverage) get(r.company, r.month).types = r.types;
    const ledgers = new Map<string, { company: string; ledger: string; category: string | null; amount: number }>();
    // Salaries are booked by journal (Salary Dr / Salary Payable Cr) and later paid to Salary Payable.
    // Count the payments to Salary Payable only in months whose salary journal is not in the uploaded registers.
    const PAYABLE = /(salar|wage).*(payable|outstanding)|(payable|outstanding).*(salar|wage)/i;
    const journalSalary = new Set(lines.filter((r) => r.type === 'Journal' && !PAYABLE.test(r.ledger) && expenseCategory(r.ledger) === 'Salaries & staff' && n(r.amount) > 0).map((r) => `${r.company}|${r.month}`));
    for (const r of lines) {
      if (PAYABLE.test(r.ledger) && (r.type !== 'Payment' || journalSalary.has(`${r.company}|${r.month}`))) continue;
      const cat = expenseCategory(r.ledger);
      const row = get(r.company, r.month);
      const a = n(r.amount);
      if (cat) {
        row.expenses += a;
        row.byCategory[cat] = (row.byCategory[cat] ?? 0) + a;
      } else row.unclear += a;
      const lk = `${r.company}|${r.ledger}`;
      const e = ledgers.get(lk) ?? { company: r.company, ledger: r.ledger, category: cat, amount: 0 };
      e.amount += a;
      ledgers.set(lk, e);
    }
    const rows = [...map.values()].sort((a, b) => a.company.localeCompare(b.company) || a.month.localeCompare(b.month));
    const months = rows.map((r) => {
      const profit = r.sales - r.purchases - r.expenses;
      const missing = ['Sales', 'Purchase', 'Payment', 'Journal'].filter((x) => !r.types.includes(x));
      // A month is incomplete while it is running, or when sales stop well before its end.
      const end = new Date(Date.UTC(Number(r.month.slice(0, 4)), Number(r.month.slice(5)), 0)).toISOString().slice(0, 10);
      const partial = r.month >= new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7) || !r.lastSale || r.lastSale < addDaysIso(end, -3);
      return { ...r, profit, margin: r.sales ? profit / r.sales : null, missing, partial };
    });
    const companies = [...new Set(months.map((m) => m.company))].map((name) => {
      // Totals cover complete months only, so a half-uploaded month does not distort the picture.
      const ms = months.filter((m) => m.company === name && !m.partial);
      const sum = (k: 'sales' | 'purchases' | 'capex' | 'expenses' | 'unclear' | 'profit') => ms.reduce((s2, m) => s2 + m[k], 0);
      const byCategory: Record<string, number> = {};
      for (const m of ms) for (const [k, v] of Object.entries(m.byCategory)) byCategory[k] = (byCategory[k] ?? 0) + v;
      return { company: name, sales: sum('sales'), purchases: sum('purchases'), capex: sum('capex'), expenses: sum('expenses'), unclear: sum('unclear'), profit: sum('profit'), margin: sum('sales') ? sum('profit') / sum('sales') : null, byCategory, months: ms.length };
    });
    const all = [...ledgers.values()].sort((a, b) => b.amount - a.amount);
    return {
      range: { from, to },
      companies,
      months,
      topExpenses: all.filter((l) => l.category).slice(0, 25),
      unclear: all.filter((l) => !l.category).slice(0, 25),
      note: 'Estimated from the uploaded registers. Costs = purchases (excluding asset buys, shown as capital spend) + expense ledgers in Payment and Journal vouchers; supplier payments, payables, advances, bank, cash and tax lines are left out. Company totals count complete months only. The final P&L needs the ledger groups from Tally.',
    };
  }
}

const addDaysIso = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const CATEGORIES: [string, RegExp][] = [
  ['Salaries & staff', /salar|wage|bonus|incentive|\besi\b|\bpf\b|provident|gratuity|staff welfare|staff food|uniform|stipend|overtime/i],
  ['Rent & lease', /\brent|lease|hire charges/i],
  ['Power, fuel & water', /electric|power|\beb\b|tneb|tangedco|diesel|fuel|petrol|\bgas\b|lpg|generator|water (charges|bill|can|supply)/i],
  ['Repairs & maintenance', /repair|maintenance|\bamc\b|spares|servic(e|ing) charges|painting|civil work/i],
  ['Marketing & sales', /advertis|marketing|promotion|digital|social media|printing|pamphlet|banner|hoarding|influencer|commission|discount allowed|brokerage/i],
  ['Depreciation', /depreciation|amortis/i],
  ['Interest & bank', /interest|bank charges|finance cost|processing fee|loan charges/i],
  ['Admin & other', /telephone|internet|broadband|mobile|stationery|insurance|professional|consultan|legal|audit|\bfees?\b|licen[cs]e|subscription|travel|conveyance|transport|freight|courier|security|housekeeping|cleaning|office|general exp|misc|rates and taxes|software|postage|donation|festival|pooja|refreshment|medical|\bexp(enses?)?\b|charges/i],
];
/** Expense category of a ledger by its name, or null when the name does not say. */
export function expenseCategory(ledger: string): string | null {
  return CATEGORIES.find(([, re]) => re.test(ledger))?.[0] ?? null;
}
