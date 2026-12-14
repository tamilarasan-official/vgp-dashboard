import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { GbpClient, gbpConfigured } from './gbp.client';

/** Guess the VGP property from the Business Profile name (can be changed later in the table). */
export function propertyFor(title: string) {
  if (/ice\s*rink/i.test(title)) return 'IR';
  if (/velocity/i.test(title)) return 'VEL';
  if (/fly\s*din/i.test(title)) return 'FLY';
  return 'WW';
}

@Injectable()
export class GbpSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GbpSyncService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
    private readonly client: GbpClient,
  ) {}

  isRunning() {
    return this.running;
  }

  private async enabled() {
    return process.env.SYNC_ENABLED === 'true' && gbpConfigured() && (await this.client.connected());
  }

  onApplicationBootstrap() {
    setTimeout(async () => {
      if ((await this.enabled()) && !this.running) await this.sync('catch-up').catch((e) => this.logger.error(`GBP catch-up failed: ${e.message}`));
    }, 120_000);
  }

  /** Hourly at :45 - new and edited reviews, replies, totals. */
  @Cron('45 * * * *', { name: 'gbp-hourly', timeZone: 'Asia/Kolkata' })
  async hourly() {
    if (!(await this.enabled()) || this.running) return;
    await this.sync('incremental').catch((e) => this.logger.error(`GBP hourly sync failed: ${e.message}`));
  }

  /** Weekly full re-read (Sunday 04:10) so deleted reviews disappear. */
  @Cron('10 4 * * 0', { name: 'gbp-weekly', timeZone: 'Asia/Kolkata' })
  async weekly() {
    if (!(await this.enabled()) || this.running) return;
    await this.sync('full').catch((e) => this.logger.error(`GBP full sync failed: ${e.message}`));
  }

  async sync(jobType: 'incremental' | 'full' | 'catch-up' | 'manual' = 'incremental') {
    if (this.running) throw new Error('A Google reviews sync is already running');
    this.running = true;
    try {
      return await this.runs.run({ sourceCode: 'gbp', jobType }, async () => {
        const accounts = await this.client.accounts();
        let read = 0;
        let written = 0;
        const seenLocations: string[] = [];
        const failed: string[] = [];
        for (const a of accounts) {
          for (const l of await this.client.locations(a.name)) {
            seenLocations.push(l.name);
            const existing = await this.prisma.gbpLocation.findUnique({ where: { locationId: l.name } });
            await this.prisma.gbpLocation.upsert({
              where: { locationId: l.name },
              create: { locationId: l.name, accountId: a.name, title: l.title, city: l.city, propertyCode: propertyFor(l.title) },
              update: { accountId: a.name, title: l.title, city: l.city, active: true },
            });
            if (!l.verified) continue;
            // Incremental: reviews updated since the last sync (2-day margin). Full / first time: everything.
            const since = jobType === 'full' || !existing?.syncedAt ? null : new Date(existing.syncedAt.getTime() - 2 * 86_400_000);
            let got: Awaited<ReturnType<GbpClient['reviews']>>;
            try {
              got = await this.client.reviews(a.name, l.name, since);
            } catch (e) {
              // One profile failing (e.g. not verified yet) must not stop the others.
              this.logger.warn(`GBP reviews for "${l.title}" failed: ${(e as Error).message.slice(0, 300)}`);
              failed.push(`${l.title}: ${(e as Error).message.slice(0, 200)}`);
              continue;
            }
            const { reviews, total, average } = got;
            read += reviews.length;
            await this.prisma.$transaction(async (tx) => {
              if (!since) await tx.gbpReview.deleteMany({ where: { locationId: l.name, reviewId: { notIn: reviews.map((r) => r.reviewId) } } });
              for (const r of reviews) {
                const data = {
                  locationId: l.name,
                  starRating: r.starRating,
                  comment: r.comment,
                  createTime: new Date(r.createTime),
                  updateTime: new Date(r.updateTime),
                  replyComment: r.replyComment,
                  replyTime: r.replyTime ? new Date(r.replyTime) : null,
                  syncedAt: new Date(),
                };
                await tx.gbpReview.upsert({ where: { reviewId: r.reviewId }, create: { reviewId: r.reviewId, ...data }, update: data });
              }
              const agg = await tx.gbpReview.aggregate({ where: { locationId: l.name }, _avg: { starRating: true }, _count: true });
              await tx.gbpLocation.update({
                where: { locationId: l.name },
                data: { averageRating: average ?? agg._avg.starRating ?? null, reviewCount: total ?? agg._count, syncedAt: new Date() },
              });
            }, { timeout: 120_000 });
            written += reviews.length;
          }
        }
        const synced = seenLocations.length - failed.length;
        if (failed.length && synced <= 0) throw new Error(`No Business Profile could be read. ${failed.join(' | ')}`);
        if (seenLocations.length) await this.prisma.gbpLocation.updateMany({ where: { locationId: { notIn: seenLocations } }, data: { active: false } });
        await this.prisma.sourceSystem.update({ where: { code: 'gbp' }, data: { status: 'live' } });
        this.logger.log(`GBP ${jobType}: ${accounts.length} accounts, ${seenLocations.length} locations, ${written} reviews`);
        return { read, written };
      });
    } finally {
      this.running = false;
    }
  }
}
