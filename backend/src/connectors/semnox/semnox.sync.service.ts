import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, dateRange, istHour, istToday, toDbDate } from '../../common/ist-date';
import { BILL_REPORT, NoReportFile, SemnoxPortal, SemnoxSite, semnoxConfigured, semnoxSites, SsrsRow } from './semnox.portal';

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

/** "1,234.50" / "(12.00)" -> number */
const money = (v: string | undefined) => {
  const s = (v ?? '').replace(/[,₹\s]/g, '');
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
  const n = Number(s.replace(/[()-]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : 0;
};

/** "10-Dec-2026 11:33 AM" (IST) -> Date */
function trxTime(v: string | undefined, fallbackDate: string): Date {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?/i.exec((v ?? '').trim());
  if (!m) return new Date(`${fallbackDate}T00:00:00+05:30`);
  let h = Number(m[4]) % 12;
  if (m[7]?.toUpperCase() === 'PM') h += 12;
  if (!m[7]) h = Number(m[4]);
  const p2 = (x: number | string) => String(x).padStart(2, '0');
  return new Date(`${m[3]}-${MONTHS[m[2].toLowerCase()] ?? '01'}-${p2(m[1])}T${p2(h)}:${m[5]}:${p2(m[6] ?? 0)}+05:30`);
}

@Injectable()
export class SemnoxSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SemnoxSyncService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
  ) {}

  isRunning() {
    return this.running;
  }

  private enabled() {
    return process.env.SYNC_ENABLED === 'true' && semnoxConfigured();
  }

  /** On start-up: fill days missed while the server was off (max 7 days). */
  onApplicationBootstrap() {
    if (!this.enabled()) return;
    setTimeout(async () => {
      const today = istToday();
      const last = await this.prisma.semnoxSale.aggregate({ _max: { businessDate: true } }).catch(() => null);
      let from = last?._max.businessDate ? last._max.businessDate.toISOString().slice(0, 10) : addDays(today, -6);
      if (from < addDays(today, -6)) from = addDays(today, -6);
      if (!this.running) await this.syncRange(from, today, 'catch-up').catch((e) => this.logger.error(`Semnox catch-up failed: ${e.message}`));
    }, 60_000);
  }

  /** Hourly at :25 - today and yesterday (late bills, day-end corrections). */
  @Cron('25 * * * *', { name: 'semnox-hourly', timeZone: 'Asia/Kolkata' })
  async hourly() {
    if (!this.enabled() || this.running) return;
    const t = istToday();
    await this.syncRange(addDays(t, -1), t, 'incremental').catch((e) => this.logger.error(`Semnox hourly sync failed: ${e.message}`));
  }

  /** Nightly 03:40 - re-check the last 3 days (refunds, reversals). */
  @Cron('40 3 * * *', { name: 'semnox-nightly', timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (!this.enabled() || this.running) return;
    const t = istToday();
    await this.syncRange(addDays(t, -3), addDays(t, -1), 'nightly').catch((e) => this.logger.error(`Semnox nightly sync failed: ${e.message}`));
  }

  /** Sync every configured site for each date in the range. One site failing does not stop the other. */
  async syncRange(from: string, to: string, jobType = 'manual') {
    if (this.running) throw new Error('A Semnox sync is already running');
    this.running = true;
    const portal = new SemnoxPortal();
    try {
      await portal.open();
      let anyOk = false;
      for (const site of semnoxSites()) {
        if (!site.billReport) {
          this.logger.warn(`Semnox ${site.code}: bill-level report not enabled for this login, skipping (set SEMNOX_${site.code}_BILL_REPORT=true once VGP grants report access)`);
          continue;
        }
        try {
          await this.runs.run({ sourceCode: 'semnox', propertyCode: site.code, jobType, rangeFrom: toDbDate(from), rangeTo: toDbDate(to) }, async () => {
            let read = 0;
            let written = 0;
            for (const d of dateRange(from, to)) {
              const rows = await portal.report(site, BILL_REPORT, d).catch(async (e) => {
                // Before opening time the new day has no bills and the portal exports nothing. That is only
                // accepted when an earlier day of this same run worked and today has no bills stored.
                const early = e instanceof NoReportFile && d === istToday() && d !== from && istHour() < 12;
                if (early && !(await this.prisma.semnoxSale.count({ where: { propertyCode: site.code, businessDate: toDbDate(d) } }))) {
                  this.logger.log(`Semnox ${site.code}: no bills yet for ${d}`);
                  return [];
                }
                throw e;
              });
              read += rows.length;
              written += await this.save(site, d, rows);
            }
            return { read, written };
          });
          anyOk = true;
        } catch (e) {
          this.logger.error(`Semnox ${site.code} ${jobType} ${from}..${to} failed: ${(e as Error).message}`);
        }
      }
      if (anyOk) await this.prisma.sourceSystem.update({ where: { code: 'semnox' }, data: { status: 'live' } });
    } finally {
      await portal.close();
      this.running = false;
    }
  }

  /** Replace one site's day with the downloaded rows (bill x major group, summed). */
  private async save(site: SemnoxSite, date: string, rows: SsrsRow[]): Promise<number> {
    const byKey = new Map<string, Prisma.SemnoxSaleCreateManyInput>();
    for (const r of rows) {
      const trxId = (r['Trxid'] ?? '').trim();
      if (!trxId) continue;
      const group = (r['Major Group Sales'] ?? '').trim() || 'Other';
      const key = `${trxId}|${group}`;
      const gross = money(r['Gross Sales']);
      const discount = money(r['Item Discounts']);
      const net = money(r['Taxable Net Amount']) + money(r['Tax Exempt Net Amount']) + money(r['ZeroTax Net Amount']);
      const tax = money(r['Tax']);
      const prev = byKey.get(key);
      if (prev) {
        prev.gross = Number(prev.gross) + gross;
        prev.discount = Number(prev.discount) + discount;
        prev.net = Number(prev.net) + net;
        prev.tax = Number(prev.tax) + tax;
      } else {
        byKey.set(key, {
          propertyCode: site.code,
          trxId,
          majorGroup: group.slice(0, 120),
          trxAt: trxTime(r['Trxdate'], date),
          businessDate: toDbDate(date),
          pos: (r['Pos'] ?? '').trim() || null,
          gross,
          discount,
          net,
          tax,
        });
      }
    }
    const data = [...byKey.values()];
    await this.prisma.$transaction([
      this.prisma.semnoxSale.deleteMany({ where: { propertyCode: site.code, businessDate: toDbDate(date) } }),
      this.prisma.semnoxSale.createMany({ data, skipDuplicates: true }),
    ]);
    return data.length;
  }
}
