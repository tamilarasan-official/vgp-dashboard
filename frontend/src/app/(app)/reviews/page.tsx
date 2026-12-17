import Link from 'next/link';
import { PageAi } from '@/components/page-ai';
import { apiGet, can, fmtDateTime, fmtInt, pctChange } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { fmtDay, RANGES, resolveRange } from '@/lib/dates';
import { BarChart, Card, Delta, Empty, Kpi, RangeTabs } from '@/components/ui';

type T = { reviews: number; rating: number | null; replied: number; replyRate: number | null; negative: number };
type Summary = {
  connected: boolean;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  overall: { rating: number | null; reviews: number; unanswered90d: number };
  kpis: T;
  previous: T;
  bucket: 'day' | 'month';
  trend: { date: string; reviews: number; rating: number | null }[];
  stars: { stars: number; count: number }[];
  locations: { id: string; title: string; city: string | null; property: string | null; rating: number | null; total: number; new: number; newRating: number | null; unanswered: number; lastReview: string | null }[];
  recent: { id: string; location: string; stars: number; comment: string | null; at: string; reply: string | null }[];
};

const PROPS = [
  { key: '', label: 'All' },
  { key: 'WW', label: 'Wonder World' },
  { key: 'IR', label: 'Ice Rink' },
  { key: 'VEL', label: 'Velocity' },
];
const R_RANGES = [...RANGES, { key: '90d', label: '90 days' }] as const;
const stars = (n: number) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
const rating = (v: number | null) => (v == null ? '–' : v.toFixed(1));
const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ range?: string; property?: string; gbp?: string; msg?: string }> }) {
  const me = await requirePerm('reviews');
  const sp = await searchParams;
  const r = sp.range === '90d' ? (() => { const x = resolveRange('30d'); const d = new Date(`${x.to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 89); return { key: '90d', from: d.toISOString().slice(0, 10), to: x.to, label: '90 days' }; })() : resolveRange(sp.range ?? '30d');
  const property = PROPS.find((p) => p.key && p.key === sp.property)?.key;
  const q = new URLSearchParams({ from: r.from, to: r.to, ...(property ? { property } : {}) });
  const d = await apiGet<Summary>(`/gbp/summary?${q}`);
  const owner = can(me, 'settings');
  const link = (p: string) => `/reviews?${new URLSearchParams({ range: r.key, ...(p ? { property: p } : {}) })}`;

  const banner =
    sp.gbp === 'connected' ? (
      <p className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">Google connected. Reviews are being loaded now – refresh this page in a minute or two.</p>
    ) : sp.gbp === 'error' ? (
      <p className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">{sp.msg ?? 'Google sign-in failed.'}</p>
    ) : null;

  if (!d?.connected) {
    return (
      <main className="space-y-4 p-4 lg:p-0">
        <h1 className="sr-only">Google Reviews</h1>
        {banner}
        <Card title="Connect Google Business Profile" sources={['gbp']}>
          <p className="text-sm text-muted">
            The dashboard reads reviews, ratings and replies of the VGP Business Profiles with Google&apos;s Business Profile API (read-only). A Google account that is an owner or manager of the profiles signs in once; after that reviews update every hour.
          </p>
          {owner ? (
            <a href="/google-business/connect" className="mt-4 inline-flex rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:opacity-90">Connect Google</a>
          ) : (
            <p className="mt-4 text-sm text-muted">Ask the dashboard owner to connect Google.</p>
          )}
        </Card>
      </main>
    );
  }

  const k = d.kpis;
  const p = d.previous;
  const maxStars = Math.max(1, ...d.stars.map((s) => s.count));

  return (
    <main className="space-y-4 p-4 lg:p-0">
      {d.connected && <PageAi page="reviews" from={r.from} to={r.to} />}
      <h1 className="sr-only">Google Reviews</h1>
      {banner}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {PROPS.map((x) => (
          <Link key={x.key || 'all'} href={link(x.key)} className={`rounded-full border px-3.5 py-1.5 ${(property ?? '') === x.key ? 'border-foreground bg-foreground text-background' : 'border-line bg-card hover:bg-subtle'}`}>
            {x.label}
          </Link>
        ))}
        <div className="ml-auto">
          <RangeTabs ranges={R_RANGES} current={r.key} base="/reviews" extra={{ property }} />
        </div>
      </div>
      <p className="-mt-1 px-1 text-xs text-muted">
        {r.label} · {fmtDay(r.from)} – {fmtDay(r.to)} · Google Business Profile · updated {fmtDateTime(d.lastSyncedAt)} (hourly)
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi title="Google rating (all time)" live value={`${rating(d.overall.rating)} ★`} sub={<span className="text-xs text-muted">{fmtInt(d.overall.reviews)} reviews in total</span>} sources={['gbp']} />
        <Kpi title="New reviews" value={fmtInt(k.reviews)} sub={<Delta value={pctChange(k.reviews, p.reviews)} />} />
        <Kpi title="Rating of new reviews" value={`${rating(k.rating)} ★`} sub={<span className="text-xs text-muted">previous period {rating(p.rating)} ★ · {fmtInt(k.negative)} with 1–2 ★</span>} />
        <Kpi title="Replied" value={k.replyRate == null ? '–' : `${Math.round(k.replyRate * 100)}%`} sub={<span className="text-xs text-muted">{fmtInt(d.overall.unanswered90d)} unanswered in last 90 days</span>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={d.bucket === 'day' ? 'New reviews per day' : 'New reviews per month'} sources={['gbp']}>
          <BarChart data={d.trend.map((t) => ({ label: d.bucket === 'day' ? fmtDay(t.date) : month(t.date), value: t.reviews, title: `${t.reviews} reviews · avg ${rating(t.rating)} ★` }))} format={fmtInt} highlight="none" />
        </Card>
        <Card title="Star split (new reviews)">
          <div className="space-y-2.5">
            {d.stars.map((s) => (
              <div key={s.stars} className="flex items-center gap-3 text-sm">
                <span className="w-8 shrink-0 tabular-nums">{s.stars} ★</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-subtle">
                  <div className={`h-full rounded-full ${s.stars >= 4 ? 'bg-emerald-500' : s.stars === 3 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${(s.count / maxStars) * 100}%` }} />
                </div>
                <span className="w-10 shrink-0 text-right tabular-nums text-muted">{fmtInt(s.count)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Business Profiles">
        {d.locations.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Profile</th>
                  <th className="px-3 text-right font-semibold">Rating</th>
                  <th className="px-3 text-right font-semibold">Total</th>
                  <th className="px-3 text-right font-semibold">New</th>
                  <th className="px-3 text-right font-semibold">New avg</th>
                  <th className="px-3 text-right font-semibold">Unanswered (90 d)</th>
                  <th className="pl-3 font-semibold">Last review</th>
                </tr>
              </thead>
              <tbody>
                {d.locations.map((l) => (
                  <tr key={l.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3 font-medium">
                      {l.title}
                      <span className="block text-xs font-normal text-muted">{[l.city, l.property].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="px-3 text-right tabular-nums">{rating(l.rating)} ★</td>
                    <td className="px-3 text-right tabular-nums">{fmtInt(l.total)}</td>
                    <td className="px-3 text-right tabular-nums">{fmtInt(l.new)}</td>
                    <td className="px-3 text-right tabular-nums">{rating(l.newRating)}</td>
                    <td className={`px-3 text-right tabular-nums ${l.unanswered ? 'font-semibold text-amber-600 dark:text-amber-400' : ''}`}>{fmtInt(l.unanswered)}</td>
                    <td className="pl-3 text-xs text-muted">{l.lastReview ? fmtDateTime(l.lastReview) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="No Business Profiles found yet. The first sync can take a few minutes; the Google account must be an owner or manager of the profiles." />
        )}
      </Card>

      <Card title="Latest reviews">
        {d.recent.length ? (
          <ul className="divide-y divide-line">
            {d.recent.map((x) => (
              <li key={x.id} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className={x.stars >= 4 ? 'text-emerald-500' : x.stars === 3 ? 'text-amber-500' : 'text-rose-500'}>{stars(x.stars)}</span>
                  <span className="font-medium">{x.location}</span>
                  <span className="text-xs text-muted">{fmtDateTime(x.at)}</span>
                  {!x.reply && <span className="rounded-md bg-amber-500/15 px-1.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">NO REPLY</span>}
                </div>
                {x.comment && <p className="mt-1 whitespace-pre-line text-sm text-muted">{x.comment.length > 600 ? `${x.comment.slice(0, 600)}…` : x.comment}</p>}
                {x.reply && <p className="mt-1.5 border-l-2 border-line pl-3 text-xs text-muted">Reply: {x.reply.length > 300 ? `${x.reply.slice(0, 300)}…` : x.reply}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="No reviews in this period." />
        )}
      </Card>
      <p className="pb-2 text-center text-xs text-muted">
        Read-only from Google Business Profile. Reviewer names and photos are not stored.
        {owner && (
          <>
            {' '}
            · <a href="/google-business/connect" className="hover:underline">Reconnect Google</a>
          </>
        )}
      </p>
    </main>
  );
}
