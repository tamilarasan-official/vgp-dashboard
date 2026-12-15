import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays, fmtDay, fmtIst, istHour, istToday, toDbDate } from '../common/ist-date';
import { change, inr, pctText } from '../common/money';
import { AlertSettings, AlertSettingsService, WATCHED, watchKey } from '../core/alert-settings.service';
import { NotificationService } from '../core/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { redact } from './comments';
import { DayRow, Line, LINES, RevenueService } from './revenue.service';

const MIN = 60_000;
const BOOT = Date.now();
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Error text from a source, without links, keys or tokens. */
const cleanError = (e: string | null) =>
  (e ?? '').replace(/https?:\/\/\S+/g, '[link]').replace(/[A-Za-z0-9+/_=-]{24,}/g, '[hidden]').replace(/\s+/g, ' ').trim().slice(0, 200);

export type SourceState = {
  key: string;
  label: string;
  state: 'ok' | 'late' | 'stopped' | 'never';
  lastSuccess: Date | null;
  lastError: string | null;
  maxAgeMin: number;
  muted: boolean;
};

/** Watches the syncs and the numbers, and raises alerts (bell + mail). */
@Injectable()
export class MonitorService {
  private readonly logger = new Logger('Monitor');
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AlertSettingsService,
    private readonly notes: NotificationService,
    private readonly revenue: RevenueService,
  ) {}

  @Cron('*/10 * * * *', { name: 'monitor', timeZone: 'Asia/Kolkata' })
  async tick() {
    if (process.env.SYNC_ENABLED !== 'true' || this.busy) return;
    this.busy = true;
    try {
      const s = await this.settings.get();
      for (const [what, job] of [
        ['sources', () => this.checkSources(s)],
        ['reviews', () => this.checkReviews()],
        ['sales', () => this.checkSales(s)],
        ['mail', () => this.notes.retryMails()],
      ] as [string, () => Promise<void>][]) {
        await job().catch((e) => this.logger.error(`Check "${what}" failed: ${(e as Error).message}`));
      }
    } finally {
      this.busy = false;
    }
  }

  // ---------- 1. is every source still syncing? ----------
  async sources(s?: AlertSettings): Promise<(SourceState & { running: boolean })[]> {
    s ??= await this.settings.get();
    const now = Date.now();
    return Promise.all(
      WATCHED.map(async (w) => {
        const where = { source: { code: w.code }, ...(w.property ? { property: { code: w.property } } : {}) };
        const [ok, failed, running] = await Promise.all([
          this.prisma.syncRun.findFirst({ where: { ...where, status: 'success' }, orderBy: { finishedAt: 'desc' }, select: { finishedAt: true } }),
          this.prisma.syncRun.findFirst({ where: { ...where, status: 'failed' }, orderBy: { finishedAt: 'desc' }, select: { finishedAt: true, error: true } }),
          // A long history import blocks the normal sync; runs left "running" by a restart do not count.
          this.prisma.syncRun.findFirst({ where: { source: { code: w.code }, status: 'running', startedAt: { gte: new Date(Math.max(BOOT, now - 6 * 60 * MIN)) } }, select: { id: true } }),
        ]);
        const last = ok?.finishedAt ?? null;
        const late = last ? now - last.getTime() > w.maxAgeMin * MIN : false;
        // After a restart the source gets its full time again before it counts as stopped.
        const settled = now - Math.max(BOOT, last?.getTime() ?? 0) > w.maxAgeMin * MIN;
        return {
          key: watchKey(w),
          label: w.label,
          state: !last ? 'never' : !late ? 'ok' : settled && !running ? 'stopped' : 'late',
          lastSuccess: last,
          lastError: failed?.finishedAt && (!last || failed.finishedAt > last) ? cleanError(failed.error) : null,
          maxAgeMin: w.maxAgeMin,
          muted: s!.mutedSources.includes(watchKey(w)),
          running: !!running,
        } as SourceState & { running: boolean };
      }),
    );
  }

  private async checkSources(s: AlertSettings) {
    const states = await this.sources(s);
    for (const x of states) {
      const key = `sync:${x.key}`;
      if (x.muted || x.state === 'ok') {
        await this.notes.resolve(key, `Working again: ${x.label}`, `${x.label} is sending data again. Last update: ${x.lastSuccess ? fmtIst(x.lastSuccess) : '–'}. Missed days are filled in by the next syncs.`, x.muted);
      } else if (x.state === 'stopped') {
        await this.notes.open({
          topic: 'sync',
          severity: 'critical',
          title: `Data stopped: ${x.label}`,
          body: [
            `No successful update since ${fmtIst(x.lastSuccess!)}. Figures for this source are out of date until it is fixed.`,
            x.lastError ? `Last error: ${x.lastError}` : 'No error was recorded; the sync may not be running.',
          ].join('\n'),
          link: '/admin/notifications',
          perm: 'alerts',
          key,
        });
      }
    }
    await this.checkNoData(s, states);
  }

  /** The sync runs without errors, but nothing new arrives. */
  private async checkNoData(s: AlertSettings, states: SourceState[]) {
    const limit = addDays(istToday(), -s.noDataDays); // this day and everything after it is empty
    const cov = await this.revenue.coverage();
    const [z] = await this.prisma.$queryRaw<{ last: Date | null }[]>`
      SELECT GREATEST((SELECT MAX(created_time) FROM zoho_lead), (SELECT MAX(created_time) FROM zoho_call)) AS last`;
    const lastDay: Record<string, string | null> = Object.fromEntries(LINES.map((l) => [l.watch, cov[l.key]?.last ?? null]));
    lastDay.zoho = z?.last ? iso(new Date(z.last.getTime() + 330 * MIN)) : null;

    // Single outlets and shops that went quiet although they were selling in the last 30 days.
    const since = toDbDate(addDays(limit, -30));
    const quiet = await this.prisma.$queryRaw<{ watch: string; name: string; last: string }[]>`
      SELECT 'petpooja' AS watch, ot.name, to_char(MAX(o.order_date), 'YYYY-MM-DD') AS last FROM pp_order o JOIN pp_outlet ot ON ot.rest_id = o.rest_id
        WHERE o.order_date >= ${since}::date GROUP BY ot.rest_id, ot.name HAVING MAX(o.order_date) < ${toDbDate(limit)}::date`;

    for (const x of states) {
      if (!(x.key in lastDay)) continue;
      const key = `nodata:${x.key}`;
      const last = lastDay[x.key];
      const parts = quiet.filter((q) => q.watch === x.key);
      const all = !!last && last < limit;
      if (x.muted) await this.notes.resolve(key, '', '', true);
      else if (x.state !== 'ok' || !last) continue; // covered by the "stopped" alert, or never had data
      else if (all || parts.length) {
        await this.notes.open({
          topic: 'sync',
          severity: 'warning',
          title: all ? `No new data: ${x.label}` : `No sales from ${parts.length} outlet${parts.length > 1 ? 's' : ''}: ${x.label}`,
          body: [
            all ? `The connection works, but nothing new has arrived since ${fmtDay(last)}.` : `The connection works, but these outlets have sent no bills:`,
            ...(all ? [] : parts.map((p) => `• ${p.name} – last bill on ${fmtDay(p.last)}`)),
            'If it was closed on purpose, you can ignore this. Otherwise check the billing system there.',
          ].join('\n'),
          link: '/admin/notifications',
          perm: 'alerts',
          key,
        });
      } else await this.notes.resolve(key, `New data again: ${x.label}`, `${x.label} is receiving new data again.`);
    }
  }

  // ---------- 2. new low reviews ----------
  async checkReviews() {
    const rows = await this.prisma.gbpReview.findMany({
      where: { starRating: { lte: 2 }, createTime: { gte: new Date(Date.now() - 3 * 86_400_000) }, location: { active: true } },
      include: { location: { select: { title: true } } },
      orderBy: { createTime: 'desc' },
      take: 100,
    });
    const told = (await this.settings.state<string[]>('reviews:alerted')) ?? [];
    const fresh = rows.filter((r) => !told.includes(r.reviewId));
    if (!fresh.length) return;
    await this.notes.raiseOnce({
      topic: 'review',
      severity: 'warning',
      title: fresh.length === 1 ? `New ${fresh[0].starRating}-star Google review` : `${fresh.length} new low Google reviews`,
      body: [
        ...fresh.slice(0, 8).map((r) => `• ${r.location.title}, ${r.starRating} star${r.starRating > 1 ? 's' : ''}, ${fmtIst(r.createTime)}: ${r.comment ? redact(r.comment).slice(0, 220) : '(no text)'}`),
        ...(fresh.length > 8 ? [`…and ${fresh.length - 8} more.`] : []),
        'A quick, polite reply on Google helps.',
      ].join('\n'),
      link: '/reviews',
      perm: 'reviews',
      key: `review:${fresh[0].reviewId}`,
    });
    await this.settings.put('reviews:alerted', rows.map((r) => r.reviewId));
  }

  // ---------- 3. yesterday far below normal ----------
  /** Compare a day with the same weekday of the 4 weeks before. Pure, so it can be tested on its own. */
  static drops(rows: DayRow[], day: string, first: Partial<Record<Line, string>>, pct: number) {
    const at = new Map(rows.map((r) => [r.date, r]));
    const out: { key: Line; label: string; sales: number; usual: number }[] = [];
    for (const l of LINES) {
      const past = [7, 14, 21, 28].map((d) => addDays(day, -d)).filter((d) => first[l.key] && d >= first[l.key]!).map((d) => at.get(d)?.[l.key] ?? 0).filter((v) => v > 0);
      if (past.length < 3) continue;
      const usual = past.reduce((a, b) => a + b, 0) / past.length;
      const sales = at.get(day)?.[l.key] ?? 0;
      if (usual >= 5000 && sales < usual * (1 - pct / 100)) out.push({ key: l.key, label: l.label, sales, usual });
    }
    return out;
  }

  private async checkSales(s: AlertSettings) {
    const h = istHour();
    const today = istToday();
    if (h < 7 || h > 12 || (await this.settings.state<string>('sales:checked')) === today) return;
    const states = await this.sources(s);
    const fresh = (l: (typeof LINES)[number]) => {
      const x = states.find((w) => w.key === l.watch);
      return x?.state === 'ok' && !!x.lastSuccess && iso(new Date(x.lastSuccess.getTime() + 330 * MIN)) === today;
    };
    const used = LINES.filter((l) => states.find((w) => w.key === l.watch)?.state !== 'never');
    if (used.some((l) => !fresh(l)) && h < 10) return; // wait for late sources until 10 am

    const day = addDays(today, -1);
    const [rows, cov] = await Promise.all([this.revenue.daily(addDays(day, -28), day), this.revenue.coverage()]);
    const first = Object.fromEntries(LINES.map((l) => [l.key, cov[l.key]?.first])) as Partial<Record<Line, string>>;
    const down = MonitorService.drops(rows, day, first, s.salesDropPct).filter((d) => fresh(LINES.find((l) => l.key === d.key)!));
    if (down.length) {
      await this.notes.raiseOnce({
        topic: 'sales',
        severity: 'warning',
        title: `Sales far below normal on ${fmtDay(day)}`,
        body: [...down.map((d) => `• ${d.label}: ${inr(d.sales)} – usual for this weekday ${inr(d.usual)} (${pctText(change(d.sales, d.usual))})`), 'Compared with the same weekday in the last 4 weeks. Rain, holidays or a closure can explain it.'].join('\n'),
        link: '/insights',
        perm: 'overview',
        key: `sales:${day}`,
      });
    }
    await this.settings.put('sales:checked', today);
  }
}
