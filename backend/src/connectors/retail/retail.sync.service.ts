import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, istToday, toDbDate } from '../../common/ist-date';
import { RetailClient, retailConfigured } from './retail.client';

/** Which VGP property the retail shops belong to (all three are inside Wonder World). */
const SHOP_PROPERTY = process.env.RETAIL_SHOP_PROPERTY || 'WW';
const num = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

@Injectable()
export class RetailSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RetailSyncService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
    private readonly client: RetailClient,
  ) {}

  isRunning() {
    return this.running;
  }

  private enabled() {
    return process.env.SYNC_ENABLED === 'true' && retailConfigured();
  }

  /** On start-up: fill days missed while the server was off (max 7 days). */
  onApplicationBootstrap() {
    if (!this.enabled()) return;
    setTimeout(async () => {
      const today = istToday();
      const last = await this.prisma.retailInvoice.aggregate({ _max: { businessDate: true } }).catch(() => null);
      let from = last?._max.businessDate ? last._max.businessDate.toISOString().slice(0, 10) : addDays(today, -6);
      if (from < addDays(today, -6)) from = addDays(today, -6);
      if (!this.running) await this.syncRange(from, today, 'catch-up').catch((e) => this.logger.error(`Retail catch-up failed: ${e.message}`));
    }, 90_000);
  }

  /** Hourly at :35 - today and yesterday. */
  @Cron('35 * * * *', { name: 'retail-hourly', timeZone: 'Asia/Kolkata' })
  async hourly() {
    if (!this.enabled() || this.running) return;
    const t = istToday();
    await this.syncRange(addDays(t, -1), t, 'incremental').catch((e) => this.logger.error(`Retail hourly sync failed: ${e.message}`));
  }

  /** Nightly 03:50 - re-check the last 3 days (returns, late edits). */
  @Cron('50 3 * * *', { name: 'retail-nightly', timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (!this.enabled() || this.running) return;
    const t = istToday();
    await this.syncRange(addDays(t, -3), addDays(t, -1), 'nightly').catch((e) => this.logger.error(`Retail nightly sync failed: ${e.message}`));
  }

  async syncRange(from: string, to: string, jobType = 'manual') {
    if (this.running) throw new Error('A Retail sync is already running');
    this.running = true;
    try {
      return await this.runs.run({ sourceCode: 'petpooja_retail', jobType, rangeFrom: toDbDate(from), rangeTo: toDbDate(to) }, async () => {
        await this.client.ensureSession();
        const shops = await this.client.shops();
        let read = 0;
        let written = 0;
        for (const shop of shops) {
          // 31-day chunks keep each register response small.
          for (let s = from; s <= to; s = addDays(s, 31)) {
            const e = addDays(s, 30) < to ? addDays(s, 30) : to;
            const rows = await this.client.salesRegister(shop.id, s, e);
            read += rows.length;
            const data: Prisma.RetailInvoiceCreateManyInput[] = rows
              .filter((r) => r.id && /^\d{4}-\d{2}-\d{2}/.test(String(r.date)))
              .map((r) => ({
                invoiceId: BigInt(r.id),
                orgId: BigInt(shop.id),
                shop: shop.name,
                propertyCode: SHOP_PROPERTY,
                businessDate: toDbDate(String(r.date).slice(0, 10)),
                voucherNo: r.voucherNumber ? String(r.voucherNumber) : null,
                taxable: num(r.taxableAmount),
                tax: num(r.taxTotal),
                discount: num(r.discountAmount),
                total: num(r.total),
                paymentMode: r.paymentMode ? String(r.paymentMode).toLowerCase() : null,
                status: r.status ? String(r.status) : null,
              }));
            await this.prisma.$transaction([
              this.prisma.retailInvoice.deleteMany({ where: { orgId: BigInt(shop.id), businessDate: { gte: toDbDate(s), lte: toDbDate(e) } } }),
              this.prisma.retailInvoice.createMany({ data, skipDuplicates: true }),
            ]);
            written += data.length;
          }
        }
        await this.prisma.sourceSystem.update({ where: { code: 'petpooja_retail' }, data: { status: 'live' } });
        this.logger.log(`Retail ${jobType} ${from}..${to}: ${shops.length} shops, ${written} invoices`);
        return { read, written };
      });
    } finally {
      this.running = false;
    }
  }
}
