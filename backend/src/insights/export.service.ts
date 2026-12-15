import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import puppeteer from 'puppeteer-core';
import { can, RequestUser } from '../auth/auth.util';
import { fmtDay } from '../common/ist-date';
import { change, pctText } from '../common/money';
import { GreythrQueryService } from '../connectors/greythr/greythr.query.service';
import { PetpoojaQueryService } from '../connectors/petpooja/petpooja.query.service';
import { ZohoQueryService } from '../connectors/zoho/zoho.query.service';
import { esc } from '../core/mail.service';
import { FeedbackService } from './feedback.service';
import { InsightsService } from './insights.service';
import { LINES, RevenueService } from './revenue.service';

type Fmt = 'text' | 'inr' | 'int' | 'pct';
type Section = { title: string; note?: string; cols: { label: string; fmt: Fmt }[]; rows: (string | number | null)[][]; total?: (string | number | null)[] };
const EXCEL: Record<Fmt, string | undefined> = { text: undefined, inr: '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"##,##0', int: '#,##0', pct: '0.0%' };
const show = (v: string | number | null, f: Fmt) =>
  v == null ? '–' : typeof v === 'string' ? v : f === 'inr' ? `₹${Math.round(v).toLocaleString('en-IN')}` : f === 'pct' ? `${(v * 100).toFixed(1)}%` : Math.round(v).toLocaleString('en-IN');

/** One business report for a period, as Excel or PDF. Contains only sections the user may see. */
@Injectable()
export class ExportService {
  private printing = false;

  constructor(
    private readonly revenue: RevenueService,
    private readonly insights: InsightsService,
    private readonly feedback: FeedbackService,
    private readonly fnb: PetpoojaQueryService,
    private readonly zoho: ZohoQueryService,
    private readonly hr: GreythrQueryService,
  ) {}

  private async sections(user: RequestUser, from: string, to: string): Promise<Section[]> {
    const out: Section[] = [];
    const T = (label: string) => ({ label, fmt: 'text' as const });
    const M = (label: string) => ({ label, fmt: 'inr' as const });
    const N = (label: string) => ({ label, fmt: 'int' as const });
    const P = (label: string) => ({ label, fmt: 'pct' as const });

    const lines = LINES.filter((l) => can(user, 'overview') || can(user, l.perm));
    if (lines.length) {
      const c = await this.revenue.compare(from, to);
      const mine = c.lines.filter((l) => lines.some((x) => x.key === l.key));
      const cur = mine.reduce((s, l) => s + l.sales, 0);
      const prev = mine.reduce((s, l) => s + l.prev, 0);
      out.push({
        title: 'Revenue',
        note: `Compared with ${fmtDay(c.prevFrom)} – ${fmtDay(c.prevTo)}. Sales include tax and exclude cancelled bills.`,
        cols: [T('Business line'), M('Sales'), M('Period before'), P('Change')],
        rows: mine.map((l) => [l.label, l.sales, l.comparable ? l.prev : null, l.comparable ? change(l.sales, l.prev) : null]),
        total: ['Total', cur, mine.every((l) => l.comparable || !l.sales) ? prev : null, mine.every((l) => l.comparable || !l.sales) ? change(cur, prev) : null],
      });
      out.push({
        title: 'Daily sales',
        cols: [T('Date'), ...lines.map((l) => M(l.label)), M('Total')],
        rows: c.daily.map((d) => [fmtDay(d.date), ...lines.map((l) => d[l.key]), lines.reduce((s, l) => s + d[l.key], 0)]),
        total: ['Total', ...lines.map((l) => mine.find((x) => x.key === l.key)!.sales), cur],
      });
    }
    if (can(user, 'insights')) {
      const o = await this.insights.outlook(to.slice(0, 7));
      if (o.total.target || o.total.projected) {
        const r = (label: string, l: { target: number | null; actual: number; projected: number | null }) => [label, l.target, l.actual, l.target ? l.actual / l.target : null, l.projected];
        out.push({
          title: `Target and forecast, ${o.month}`,
          note: 'Month-end is an estimate from recent sales and the usual pattern of the week. It does not know about holidays, weather or events.',
          cols: [T('Business line'), M('Target'), M('Sales so far'), P('Achieved'), M('Estimated month-end')],
          rows: o.lines.map((l) => r(l.label, l)),
          total: r('Total', o.total),
        });
      }
    }
    if (can(user, 'fnb')) {
      const f = await this.fnb.summary({ from, to });
      out.push({ title: 'Food & Beverage by outlet', cols: [T('Outlet'), M('Sales'), N('Bills'), M('Average bill')], rows: f.byOutlet.map((o) => [o.name, o.sales, o.bills, o.avgBill]), total: ['Total', f.kpis.sales, f.kpis.bills, f.kpis.avgBill] });
      out.push({ title: 'Top food items', cols: [T('Item'), T('Category'), N('Quantity'), M('Sales')], rows: f.topItems.slice(0, 15).map((i) => [i.name, i.category ?? '', i.qty, i.sales]) });
    }
    if (can(user, 'crm')) {
      const z = await this.zoho.summary(from, to, 'ALL');
      out.push({
        title: 'Leads and calls',
        cols: [T('Property'), N('New leads'), N('Calls answered'), N('Calls missed'), N('Outgoing calls')],
        rows: z.byProperty.map((p) => [p.name, p.leads, p.inbound, p.missed, p.outbound]),
        total: ['Total', z.kpis.leads, z.kpis.inbound, z.kpis.missed, z.kpis.outbound],
      });
    }
    if (can(user, 'hr')) {
      const h = await this.hr.summary(from, to, 'ALL');
      out.push({
        title: 'Staff attendance',
        cols: [T('Area'), N('Staff'), P('Attendance'), N('Days absent'), N('Days on leave'), N('Late arrivals')],
        rows: h.byGroup.map((g) => [g.name, g.employees, g.rate, g.absent, g.leave, g.late]),
        total: ['Total', h.kpis.employeesInPeriod, h.kpis.attendanceRate, h.kpis.absentDays, h.kpis.leaveDays, h.kpis.lateIns],
      });
    }
    if (can(user, 'feedback.view')) {
      const i = await this.feedback.issues(90);
      if (i.themes.length) out.push({ title: 'Visitor complaints', note: 'Last 90 days.', cols: [T('Topic'), N('Complaints'), N('Serious'), N('Praise'), T('What visitors say')], rows: i.themes.map((t) => [t.label, t.negatives, t.serious, t.positives, t.summary ?? '']) });
    }
    return out;
  }

  async excel(user: RequestUser, from: string, to: string): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VGP Dashboard';
    for (const s of await this.sections(user, from, to)) {
      const ws = wb.addWorksheet(s.title.replace(/[\\/*?:[\]]/g, '-').slice(0, 31), { pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } });
      ws.addRow([s.title]).font = { bold: true, size: 14 };
      ws.addRow([`${fmtDay(from)} – ${fmtDay(to)} ${to.slice(0, 4)}${s.note ? `. ${s.note}` : ''}`]).font = { color: { argb: 'FF6B7280' } };
      ws.addRow([]);
      const head = ws.addRow(s.cols.map((c) => c.label));
      head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      head.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111827' } }));
      for (const r of s.rows) ws.addRow(r);
      if (s.total) ws.addRow(s.total).font = { bold: true };
      s.cols.forEach((c, i) => {
        const col = ws.getColumn(i + 1);
        const longest = Math.max(c.label.length, ...s.rows.map((r) => show(r[i], c.fmt).length));
        col.width = Math.min(60, Math.max(12, longest + 3));
        if (c.fmt !== 'text') {
          col.alignment = { horizontal: 'right' };
          for (let r = 5; r <= ws.rowCount; r++) ws.getCell(r, i + 1).numFmt = EXCEL[c.fmt]!;
        }
      });
      ws.views = [{ state: 'frozen', ySplit: 4 }];
    }
    if (!wb.worksheets.length) wb.addWorksheet('Report').addRow(['Your role has no data to export.']);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  async pdf(user: RequestUser, from: string, to: string): Promise<Buffer> {
    if (this.printing) throw new ServiceUnavailableException('Another PDF is being made. Please try again in a few seconds.');
    this.printing = true;
    try {
      const sections = await this.sections(user, from, to);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font:11px/1.45 "DejaVu Sans","Noto Sans",Arial,sans-serif;color:#111827;margin:0}
h1{font-size:20px;margin:0}.sub{color:#6b7280;margin:2px 0 18px}h2{font-size:14px;margin:20px 0 4px;break-after:avoid}
.note{color:#6b7280;margin:0 0 6px;break-after:avoid}table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr,.keep{break-inside:avoid}
th{background:#111827;color:#fff;font-weight:600;text-align:right;padding:5px 7px}td{border-bottom:1px solid #e5e7eb;padding:4px 7px;text-align:right}
th.t,td.t{text-align:left}tfoot{display:table-row-group}tfoot td{font-weight:700;border-top:1.5px solid #111827}.down{color:#b91c1c}.up{color:#15803d}</style></head><body>
<h1>VGP Wonder World – Business report</h1><p class="sub">${esc(fmtDay(from))} – ${esc(fmtDay(to))} ${to.slice(0, 4)} · Confidential</p>
${sections.length ? '' : '<p>Your role has no data to export.</p>'}
${sections.filter((s) => s.rows.length).map((s) => {
  const tr = (r: (string | number | null)[]) => `<tr>${r.map((v, i) => {
    const c = s.cols[i];
    const isChange = c.label === 'Change' && typeof v === 'number';
    return `<td class="${c.fmt === 'text' ? 't' : ''} ${isChange ? ((v as number) < 0 ? 'down' : 'up') : ''}">${esc(isChange ? pctText(v as number) : show(v, c.fmt))}</td>`;
  }).join('')}</tr>`;
  return `<section class="${s.rows.length <= 10 ? 'keep' : ''}"><h2>${esc(s.title)}</h2>${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}<table><thead><tr>${s.cols.map((c) => `<th class="${c.fmt === 'text' ? 't' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(tr).join('')}</tbody>${s.total ? `<tfoot>${tr(s.total)}</tfoot>` : ''}</table></section>`;
}).join('')}</body></html>`;
      const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
      try {
        const page = await browser.newPage();
        await page.setJavaScriptEnabled(false);
        await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });
        return Buffer.from(
          await page.pdf({
            format: 'A4',
            landscape: true,
            printBackground: true,
            margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' },
            displayHeaderFooter: true,
            headerTemplate: '<span></span>',
            footerTemplate: '<div style="font-size:8px;color:#6b7280;width:100%;text-align:center">VGP Dashboard · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
          }),
        );
      } finally {
        await browser.close().catch(() => undefined);
      }
    } finally {
      this.printing = false;
    }
  }
}
