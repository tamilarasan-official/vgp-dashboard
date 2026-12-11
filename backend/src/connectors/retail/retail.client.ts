import { Injectable, Logger } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import puppeteer from 'puppeteer-core';

/*
 * Petpooja Retail = "Petpooja Invoice" web app (business.petpooja.com) with the dedicated, view-only
 * dashboard login. Login asks for an email OTP: the code is read from the dashboard Gmail inbox
 * (IMAP, app password). After that the session is kept alive with the refresh token (30 days),
 * so an OTP is only needed after a restart. Read-only: only reads the Sales Register.
 */

const WEB = 'https://business.petpooja.com';
const API = 'https://business-api.petpooja.com/api/v1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type RetailShop = { id: number; name: string };
export type RetailInvoiceRow = {
  id: number;
  date: string;
  voucherNumber?: string;
  taxableAmount?: number;
  taxTotal?: number;
  total?: number;
  discountAmount?: number;
  paymentMode?: string;
  status?: string;
};

export const retailConfigured = () => !!(process.env.RETAIL_PORTAL_USERNAME && process.env.RETAIL_PORTAL_PASSWORD && process.env.RETAIL_OTP_MAIL_APP_PASSWORD);

@Injectable()
export class RetailClient {
  private readonly logger = new Logger(RetailClient.name);
  private cookies = new Map<string, string>();

  private headers(json = false): Record<string, string> {
    return {
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      origin: WEB,
      referer: `${WEB}/`,
      accept: 'application/json',
      ...(json ? { 'content-type': 'application/json' } : {}),
    };
  }

  private keepCookies(res: Response) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      if (i > 0) this.cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
    }
  }

  /** Reads the newest Petpooja OTP that arrived after `since` from the dashboard mailbox. */
  private async readOtp(since: number): Promise<string> {
    const c = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user: process.env.RETAIL_PORTAL_USERNAME!, pass: (process.env.RETAIL_OTP_MAIL_APP_PASSWORD ?? '').replace(/\s/g, '') },
      logger: false,
    });
    await c.connect();
    const lock = await c.getMailboxLock('INBOX');
    try {
      for (let i = 0; i < 30; i++) {
        let code: string | null = null;
        for await (const m of c.fetch({ since: new Date(since - 86_400_000) }, { envelope: true, source: true })) {
          const from = m.envelope?.from?.[0]?.address ?? '';
          const at = m.envelope?.date?.getTime() ?? 0;
          if (!/petpooja/i.test(from) || at < since - 60_000 || !m.source) continue;
          const text = m.source.toString('utf8').replace(/=\r?\n/g, '').replace(/<[^>]+>/g, ' ');
          code = (/(?:otp|code|verification)[^0-9]{0,80}(\d{6})/i.exec(text) ?? /\b(\d{6})\b/.exec(text))?.[1] ?? code;
        }
        if (code) return code;
        await sleep(4000);
      }
    } finally {
      lock.release();
      await c.logout().catch(() => undefined);
    }
    throw new Error('Petpooja Retail OTP email did not arrive');
  }

  /** Full login in a headless browser (password + email OTP), then keep only the API cookies. */
  private async login() {
    const b = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    try {
      const p = await b.newPage();
      p.setDefaultTimeout(60_000);
      await p.goto(`${WEB}/login`, { waitUntil: 'networkidle2' });
      await p.type('input[name=email]', process.env.RETAIL_PORTAL_USERNAME ?? '');
      await p.type('input[name=password]', process.env.RETAIL_PORTAL_PASSWORD ?? '');
      const since = Date.now();
      await p.click('button[type=submit]');
      await sleep(5000);
      if (/\/login/.test(p.url())) {
        const boxes = await p.$$('input[maxlength="6"], input[maxlength="1"]');
        if (!boxes.length) throw new Error('Petpooja Retail login failed (check username / password)');
        const code = await this.readOtp(since);
        if (boxes.length >= 6) for (let i = 0; i < 6; i++) await boxes[i].type(code[i]);
        else await boxes[0].type(code);
        await p.evaluate(() => ([...document.querySelectorAll('button')].find((x) => /verify/i.test(x.textContent ?? '')) as HTMLElement | undefined)?.click());
        await p.waitForFunction(() => !location.pathname.startsWith('/login'), { timeout: 60_000 });
      }
      this.cookies.clear();
      for (const c of await p.cookies('https://business-api.petpooja.com')) this.cookies.set(c.name, c.value);
      if (!this.cookies.has('refreshToken')) throw new Error('Petpooja Retail login did not return a session');
      this.logger.log('Petpooja Retail: logged in (OTP read from mailbox)');
    } finally {
      await b.close().catch(() => undefined);
    }
  }

  /** Make sure we have a working session: refresh the access token, log in again only if that fails. */
  async ensureSession() {
    if (this.cookies.has('refreshToken')) {
      const r = await fetch(`${API}/auth/refresh-token`, { method: 'POST', headers: this.headers(true), body: '{}' });
      if (r.ok) {
        this.keepCookies(r);
        return;
      }
    }
    await this.login();
  }

  private async call<T>(method: 'GET' | 'PATCH', path: string): Promise<T> {
    let r = await fetch(`${API}${path}`, { method, headers: this.headers() });
    if (r.status === 401) {
      await this.ensureSession();
      r = await fetch(`${API}${path}`, { method, headers: this.headers() });
    }
    if (!r.ok) throw new Error(`Petpooja Retail ${method} ${path.split('?')[0]} -> HTTP ${r.status}`);
    this.keepCookies(r);
    return (await r.json()) as T;
  }

  async shops(): Promise<RetailShop[]> {
    const j = await this.call<{ data: { id: number; name: string }[] }>('GET', '/organizations/user-organizations');
    return (j.data ?? []).map((o) => ({ id: Number(o.id), name: String(o.name) }));
  }

  /** Switch the session to one shop, then read its Sales Register for the given dates. */
  async salesRegister(shopId: number, from: string, to: string): Promise<RetailInvoiceRow[]> {
    await this.call('PATCH', `/organizations/switch-organization/${shopId}`);
    const j = await this.call<{ data: RetailInvoiceRow[] }>('GET', `/reports/sales/register?startDate=${from}&endDate=${to}&sortBy=date`);
    return j.data ?? [];
  }
}
