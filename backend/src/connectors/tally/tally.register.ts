import ExcelJS from 'exceljs';

/*
 * Reader for TallyPrime "Register" Excel exports (Sales / Purchase / Receipt / Payment / Contra /
 * Journal / Debit Note / Credit Note Register), as exported by the accounts team.
 *
 * Layout: company name in A1, "<Type> Register" and "1-Apr-26 to 11-Dec-26" in the header block,
 * a "Date | Particulars | Vch Type | Vch No. | Debit | Credit" row, then one block per voucher:
 *   date row  : Date | first ledger | type | number | amount (Dr or Cr)
 *   line rows : ledger name with its Dr / Cr amount
 *   other rows: bill references / bank details (amounts in other columns - ignored), narration (ignored)
 * Narrations are not stored.
 */

export type RegisterLine = { ledgerName: string; amount: number }; // credit +, debit -
export type RegisterVoucher = { key: string; date: string; voucherType: string; voucherNumber: string | null; partyLedger: string | null; isCancelled: boolean; lines: RegisterLine[] };
export type Register = { company: string; register: string; from: string; to: string; vouchers: RegisterVoucher[] };

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

/** "1-Apr-26" -> "2026-04-01" */
function tallyDate(s: string): string | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/.exec(s.trim());
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
}

function val(c: ExcelJS.Cell): unknown {
  const v = c.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return v.result;
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text;
    return null;
  }
  return v;
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() && !isNaN(Number(v.replace(/,/g, ''))) ? Number(v.replace(/,/g, '')) : null);
const iso = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10); // Excel dates are local (IST) midnight

/** Known companies (Tally company name -> name used in the dashboard). */
export const TALLY_COMPANIES = ['VGP Promoters Private Limited', 'VGP Madras Canteen LLP'];

/** Returns null if the workbook is not a Tally voucher register. */
export async function readRegister(buf: Buffer): Promise<Register | null> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return null;

  let company = '';
  let register = '';
  let from: string | null = null;
  let to: string | null = null;
  const col = { type: 0, no: 0, dr: 0, cr: 0 };
  let headerRow = 0;

  for (let i = 1; i <= Math.min(ws.rowCount, 20) && !headerRow; i++) {
    const r = ws.getRow(i);
    const a = str(val(r.getCell(1)));
    if (i === 1) company = a;
    if (/\bRegister$/i.test(a)) register = a.replace(/\s*Register$/i, '').trim();
    const period = /^(\d{1,2}-[A-Za-z]{3}-\d{2,4})\s+to\s+(\d{1,2}-[A-Za-z]{3}-\d{2,4})$/.exec(a);
    if (period) (from = tallyDate(period[1])), (to = tallyDate(period[2]));
    if (a === 'Date') {
      headerRow = i;
      r.eachCell((c, ci) => {
        const t = str(val(c));
        if (t === 'Vch Type') col.type = ci;
        if (t === 'Vch No.') col.no = ci;
        if (t === 'Debit') col.dr = ci;
        if (t === 'Credit') col.cr = ci;
      });
    }
  }
  if (!headerRow || !register || !from || !to || !col.type || !col.dr || !col.cr) return null;
  const canonical = TALLY_COMPANIES.find((c) => c.toLowerCase() === company.toLowerCase());
  if (!canonical) throw new Error(`Unknown company "${company}" in the Tally file`);

  const vouchers: RegisterVoucher[] = [];
  const seen = new Map<string, number>();
  let cur: RegisterVoucher | null = null;
  const amountOf = (r: ExcelJS.Row) => {
    const dr = num(val(r.getCell(col.dr)));
    const cr = num(val(r.getCell(col.cr)));
    if (dr == null && cr == null) return null;
    return (cr ?? 0) - (dr ?? 0);
  };

  for (let i = headerRow + 1; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const a = val(r.getCell(1));
    const particulars = str(val(r.getCell(2)));
    const type = val(r.getCell(col.type));
    if (a instanceof Date) {
      // A damaged header row (every cell filled with the date) still starts a voucher of this register's type.
      const ok = typeof type === 'string' && type.trim();
      const vType = ok ? (type as string).trim() : register;
      const date = iso(a);
      const no = ok ? str(val(r.getCell(col.no))) || null : null;
      const base = `xl:${vType}:${no ?? '-'}:${date}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const amt = ok ? amountOf(r) : null;
      cur = {
        key: n > 1 ? `${base}#${n}` : base,
        date,
        voucherType: vType,
        voucherNumber: no,
        partyLedger: ok ? particulars || null : null,
        isCancelled: amt == null && /cancel/i.test(particulars),
        lines: [],
      };
      if (ok && particulars && amt != null) cur.lines.push({ ledgerName: particulars, amount: amt });
      vouchers.push(cur);
      continue;
    }
    if (!cur || str(a) === 'Total:') continue;
    const amt = amountOf(r);
    if (particulars && amt != null) cur.lines.push({ ledgerName: particulars, amount: amt });
  }
  return { company: canonical, register, from, to, vouchers };
}
