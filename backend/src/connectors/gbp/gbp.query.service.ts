import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays } from '../../common/ist-date';

const n = (v: unknown) => Number(v ?? 0) || 0;
/** IST calendar day boundaries as timestamps. */
const start = (d: string) => new Date(`${d}T00:00:00+05:30`);
const end = (d: string) => new Date(`${addDays(d, 1)}T00:00:00+05:30`);

@Injectable()
export class GbpQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: SyncRunService,
  ) {}

  private where(from: string, to: string, property?: string) {
    const p = [Prisma.sql`l.active`, Prisma.sql`r.create_time >= ${start(from)}`, Prisma.sql`r.create_time < ${end(to)}`];
    if (property) p.push(Prisma.sql`l.property_code = ${property}`);
    return Prisma.sql`FROM gbp_review r JOIN gbp_location l ON l.location_id = r.location_id WHERE ${Prisma.join(p, ' AND ')}`;
  }

  private async totals(from: string, to: string, property?: string) {
    const [t] = await this.prisma.$queryRaw<any[]>`
      SELECT COUNT(*)::int AS reviews, AVG(r.star_rating)::float AS rating,
             COUNT(*) FILTER (WHERE r.reply_comment IS NOT NULL)::int AS replied,
             COUNT(*) FILTER (WHERE r.star_rating <= 2)::int AS negative
      ${this.where(from, to, property)}`;
    const reviews = n(t?.reviews);
    return { reviews, rating: t?.rating == null ? null : Math.round(t.rating * 100) / 100, replied: n(t?.replied), replyRate: reviews ? n(t?.replied) / reviews : null, negative: n(t?.negative) };
  }

  async summary(f: { from: string; to: string; property?: string }) {
    const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
    const prevTo = addDays(f.from, -1);
    const prevFrom = addDays(prevTo, -(days - 1));
    const w = this.where(f.from, f.to, f.property);
    const bucket = days <= 62 ? Prisma.sql`to_char(r.create_time AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')` : Prisma.sql`to_char(r.create_time AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')`;
    const propFilter = f.property ? Prisma.sql`AND l.property_code = ${f.property}` : Prisma.empty;
    const [kpis, previous, trend, stars, locations, recent, unanswered, conn, lastSync] = await Promise.all([
      this.totals(f.from, f.to, f.property),
      this.totals(prevFrom, prevTo, f.property),
      this.prisma.$queryRaw<any[]>`SELECT ${bucket} AS date, COUNT(*)::int AS reviews, AVG(r.star_rating)::float AS rating ${w} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<any[]>`SELECT r.star_rating AS stars, COUNT(*)::int AS count ${w} GROUP BY 1`,
      this.prisma.$queryRaw<any[]>`
        SELECT l.location_id AS id, l.title, l.city, l.property_code AS property, l.average_rating::float AS rating, l.review_count AS total,
               COUNT(r.review_id) FILTER (WHERE r.create_time >= ${start(f.from)} AND r.create_time < ${end(f.to)})::int AS new,
               AVG(r.star_rating) FILTER (WHERE r.create_time >= ${start(f.from)} AND r.create_time < ${end(f.to)})::float AS new_rating,
               COUNT(r.review_id) FILTER (WHERE r.reply_comment IS NULL AND r.create_time >= now() - interval '90 days')::int AS unanswered,
               MAX(r.create_time) AS last_review
        FROM gbp_location l LEFT JOIN gbp_review r ON r.location_id = l.location_id
        WHERE l.active ${propFilter} GROUP BY l.location_id ORDER BY l.review_count DESC`,
      this.prisma.$queryRaw<any[]>`
        SELECT r.review_id AS id, l.title AS location, r.star_rating AS stars, r.comment, r.create_time AS at, r.reply_comment AS reply
        ${w} ORDER BY r.create_time DESC LIMIT 25`,
      this.prisma.$queryRaw<any[]>`
        SELECT COUNT(*)::int AS count FROM gbp_review r JOIN gbp_location l ON l.location_id = r.location_id
        WHERE l.active AND r.reply_comment IS NULL AND r.create_time >= now() - interval '90 days' ${propFilter}`,
      this.prisma.gbpConnection.findUnique({ where: { id: 1 }, select: { connectedAt: true } }),
      this.runs.lastSuccess('gbp'),
    ]);
    const locs = locations.map((l) => ({ id: l.id, title: l.title, city: l.city, property: l.property, rating: l.rating, total: n(l.total), new: n(l.new), newRating: l.new_rating, unanswered: n(l.unanswered), lastReview: l.last_review }));
    const totalReviews = locs.reduce((s, l) => s + l.total, 0);
    const overall = totalReviews ? locs.reduce((s, l) => s + (l.rating ?? 0) * l.total, 0) / totalReviews : null;
    return {
      range: { from: f.from, to: f.to },
      connected: !!conn,
      connectedAt: conn?.connectedAt ?? null,
      lastSyncedAt: lastSync?.finishedAt ?? null,
      overall: { rating: overall == null ? null : Math.round(overall * 100) / 100, reviews: totalReviews, unanswered90d: n(unanswered[0]?.count) },
      kpis,
      previous,
      bucket: days <= 62 ? 'day' : 'month',
      trend: trend.map((t) => ({ date: t.date, reviews: n(t.reviews), rating: t.rating })),
      stars: [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: n(stars.find((x) => n(x.stars) === s)?.count) })),
      locations: locs,
      recent: recent.map((r) => ({ id: r.id, location: r.location, stars: n(r.stars), comment: r.comment, at: r.at, reply: r.reply })),
    };
  }
}
