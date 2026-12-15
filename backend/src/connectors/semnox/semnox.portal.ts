import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer, { Browser, Page } from 'puppeteer-core';
import { addDays } from '../../common/ist-date';

/*
 * Reads Semnox / Tixera "web reports" (ASP.NET + SSRS report viewer) with the dedicated,
 * view-only dashboard login. Read-only: it only opens a report, sets the dates and exports CSV.
 */

export type SemnoxSite = { code: 'WW' | 'IR'; url: string; billReport: boolean };
export type SsrsRow = Record<string, string>;

export const BILL_REPORT = 'BillWise Summary Report -Transaction level';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function semnoxSites(): SemnoxSite[] {
  const out: SemnoxSite[] = [];
  // Ice Rink first: its login has full report access, so its sync records a successful
  // run (and the "last synced" time) even if Wonder World is slow or unavailable.
  if (process.env.SEMNOX_IR_PORTAL_URL)
    out.push({ code: 'IR', url: process.env.SEMNOX_IR_PORTAL_URL, billReport: process.env.SEMNOX_IR_BILL_REPORT !== 'false' });
  // Wonder World only runs with SEMNOX_WW_BILL_REPORT=true (the docker-compose default since VGP
  // granted its login the bill-level report in Dec 2026).
  if (process.env.SEMNOX_WW_PORTAL_URL)
    out.push({ code: 'WW', url: process.env.SEMNOX_WW_PORTAL_URL, billReport: process.env.SEMNOX_WW_BILL_REPORT === 'true' });
  return out;
}

export const semnoxConfigured = () => !!(process.env.SEMNOX_PORTAL_USERNAME && process.env.SEMNOX_PORTAL_PASSWORD && semnoxSites().length);

/** Minimal CSV parser (quoted fields, commas, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v !== ''));
}

/**
 * SSRS CSV export: first row holds text-box names; each data row repeats the column label in
 * headerTextBoxN and the value in detailRowTextBoxN. Returns rows keyed by the visible label.
 */
export function ssrsRows(text: string): SsrsRow[] {
  const [head, ...data] = parseCsv(text);
  if (!head) return [];
  const pairs: [number, number][] = [];
  head.forEach((name, i) => {
    const m = /^headerTextBox(\d+)$/.exec(name);
    if (m) {
      const j = head.indexOf(`detailRowTextBox${m[1]}`);
      if (j >= 0) pairs.push([i, j]);
    }
  });
  return data.map((r) => Object.fromEntries(pairs.map(([h, v]) => [r[h] ?? '', (r[v] ?? '').trim()])));
}

/** The report opened, but the portal gave no file. Normal for a day that has no bills yet. */
export class NoReportFile extends Error {}

export class SemnoxPortal {
  private browser: Browser | null = null;

  async open() {
    this.browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
  }

  async close() {
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
  }

  private async login(site: SemnoxSite): Promise<Page> {
    const p = await this.browser!.newPage();
    p.setDefaultTimeout(60_000);
    await p.goto(site.url, { waitUntil: 'networkidle2' });
    await p.type('#txtUserName', process.env.SEMNOX_PORTAL_USERNAME ?? '');
    await p.type('#txtPassword', process.env.SEMNOX_PORTAL_PASSWORD ?? '');
    await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => undefined), p.click('#btnLogin')]);
    if (!/home\.aspx/i.test(p.url())) throw new Error(`${site.code}: login failed (check username / password)`);
    return p;
  }

  private async logout(p: Page) {
    await p.evaluate(() => (window as any).__doPostBack?.('ctl00$btnLogout', '')).catch(() => undefined);
    await sleep(800);
    await p.close().catch(() => undefined);
  }

  /**
   * Report IDs differ per site: look the report up by its name in the report menus. Each menu is
   * opened through its own link, because the control IDs in it change when Tixera updates the page.
   */
  private async findReportId(p: Page, site: SemnoxSite, name: string): Promise<string> {
    const read = () =>
      p.evaluate(() => {
        const links = [...document.querySelectorAll('a')].map((a) => ({ text: (a.textContent ?? '').replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') ?? '' }));
        return {
          menus: links.flatMap((l) => {
            const m = /__doPostBack\('([^']*ReportName\d+)'\s*,\s*'([^']*)'/.exec(l.href);
            return m ? [{ target: m[1], arg: m[2] }] : [];
          }),
          reports: links.flatMap((l) => {
            const id = /CustomReportViewer\.aspx/i.test(l.href) ? /[?&]ID=(\d+)/i.exec(l.href)?.[1] : undefined;
            return id ? [{ name: l.text, id }] : [];
          }),
        };
      });
    const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
    const seen = new Set<string>();
    const pick = (reports: { name: string; id: string }[]) => {
      reports.forEach((r) => seen.add(r.name));
      return reports.find((r) => norm(r.name) === norm(name))?.id;
    };

    const home = await read();
    let id = pick(home.reports);
    for (const m of id ? [] : home.menus) {
      await Promise.all([
        p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30_000 }).catch(() => undefined),
        p.evaluate((target, arg) => (window as any).__doPostBack(target, arg), m.target, m.arg),
      ]);
      id = pick((await read()).reports);
      if (id) break;
    }
    if (!id) throw new Error(`${site.code}: report "${name}" is not available for this login (${home.menus.length} menus, ${seen.size} reports visible)`);
    return id;
  }

  /** Download one report as CSV for business date `date` (00:00 to next day 00:00) and parse it. */
  async report(site: SemnoxSite, name: string, date: string): Promise<SsrsRow[]> {
    const dir = await mkdtemp(join(tmpdir(), 'semnox-'));
    const p = await this.login(site);
    try {
      const id = await this.findReportId(p, site, name);
      const cdp = await p.createCDPSession();
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
      await p.goto(new URL(`Parafait/CustomReportViewer.aspx?Report=${id} , Dynamic Report&ID=${id}&name=${name}&type=P`, site.url).href, { waitUntil: 'networkidle2' });
      const ok = await p.evaluate(
        (from: string, to: string) => {
          const w = window as any;
          const d = (s: string) => {
            const [y, m, dd] = s.split('-').map(Number);
            return new Date(y, m - 1, dd);
          };
          const f = w.$find?.('radFromDate');
          const t = w.$find?.('radToDate');
          if (!f || !t) return false;
          f.set_selectedDate(d(from));
          t.set_selectedDate(d(to));
          return true;
        },
        date,
        addDays(date, 1),
      );
      if (!ok) throw new Error(`${site.code}: report date pickers not found`);
      await Promise.all([
        p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120_000 }).catch(() => undefined),
        p.evaluate(() => (document.getElementById('btnRefreshReport') as HTMLElement).click()),
      ]);
      await sleep(3000);
      await p.select('#rptViewer_ReportToolbar_ExportGr_FormatList_DropDownList', 'CSV');
      const clicked = await p.evaluate(() => {
        const a = [...document.querySelectorAll('a')].find((x) => x.textContent?.trim() === 'Export') as HTMLElement | undefined;
        a?.click();
        return !!a;
      });
      if (!clicked) throw new Error(`${site.code}: export button not found`);
      for (let i = 0; i < 90; i++) {
        const files = (await readdir(dir)).filter((f) => f.endsWith('.csv'));
        if (files.length) {
          await sleep(500);
          return ssrsRows(await readFile(join(dir, files[0]), 'utf8'));
        }
        await sleep(1000);
      }
      throw new NoReportFile(`${site.code}: CSV download timed out for ${date}`);
    } finally {
      await this.logout(p);
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
