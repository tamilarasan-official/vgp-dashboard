import Link from 'next/link';
import { apiGet, can, fmtINRShort } from '@/lib/api';
import { fmtDay, istToday, RANGES, resolveRange } from '@/lib/dates';
import { requirePerm } from '@/lib/guard';
import { CoasterChart, type CoasterDay } from '@/components/coaster-chart';
import { CardShell } from '@/components/card-shell';
import { RangeTabs } from '@/components/ui';
import { AutoRefresh } from '@/components/auto-refresh';
import { DetailTable } from '@/components/detail-table';
import { AssistantChat } from '../_assistant/assistant-chat';

type Brief = { headline: string; good: string[]; watch: string[]; next: string[]; from: string; to: string; day: string; source: string };
type Prop = {
  code: 'WW' | 'IR' | 'VEL';
  name: string;
  kind: string;
  total: number;
  prevTotal: number;
  change: number | null;
  comparable: boolean;
  historyFrom: string | null;
  parts: { label: string; value: number }[];
  daily: { date: string; value: number; prev: number | null; prevDate: string | null; running: boolean; tickets: number; fnb: number; retail: number }[];
  best: { date: string; value: number } | null;
  weekendAvg: number | null;
  weekdayAvg: number | null;
  month: { month: string; actual: number; forecast: number | null; target: number | null };
  google: { rating: number; total: number; new90: number; avg90: number | null; unanswered90: number; lowReview: { stars: number; date: string; text: string } | null } | null;
  survey: { fileName: string; from: string | null; to: string | null; responses: number; nps: number | null; ratings: { question: string; average: number; outOf: number }[]; themes: { theme: string; mentions: number; summary: string }[] } | null;
  brief: Brief | null;
};
type Data = { from: string; to: string; prevFrom: string; prevTo: string; today: string; briefFrom: string; briefTo: string; fnb: { outlets: number; mapped: number }; properties: Prop[]; writing: string[] };

const COLOR = { WW: ['var(--p-ww)', 'var(--p-ww-wash)'], IR: ['var(--p-ir)', 'var(--p-ir-wash)'], VEL: ['var(--p-vel)', 'var(--p-vel-wash)'] } as const;
const ASKS = {
  WW: ['Wonder World this month vs last month', 'Which days were weakest this month?', 'Wonder World F&B and retail this week'],
  IR: ['Ice Rink this month vs last month', 'Ice Rink weekday vs weekend', 'Ice Rink revenue by day this week'],
  VEL: ['Velocity this month vs last month', 'Velocity weekday vs weekend', 'Velocity revenue by day this week'],
} as const;
const DISPLAY = 'font-[family-name:var(--font-display)]';

/** *phrase* = highlighted in the property colour, **text** = bold. Plain text otherwise; no HTML is injected. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <b key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </b>
        ) : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? (
          <em key={i} className="not-italic" style={{ color: 'var(--p)' }}>
            {p.slice(1, -1)}
          </em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

const sign = (v: number | null) => (v == null ? '' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}%`);
const tone = (v: number | null) => (v == null ? 'text-muted' : v >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');

function Row({ label, value, note, noteClass = 'text-muted' }: { label: string; value: string; note?: string; noteClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dotted border-line py-2.5">
      <span className="text-[13px] text-muted">{label}</span>
      <b className="whitespace-nowrap font-mono text-[16px] font-medium tracking-tight">
        {value}
        {note && <small className={`ml-1.5 text-[11.5px] font-normal ${noteClass}`}>{note}</small>}
      </b>
    </div>
  );
}

function Eyebrow({ children, dot }: { children: React.ReactNode; dot?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
      {dot && <i className="h-2 w-2 rounded-full" style={{ background: 'var(--p)', boxShadow: '0 0 0 4px color-mix(in srgb, var(--p) 25%, transparent)' }} />}
      {children}
    </div>
  );
}

export default async function AiAnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; p?: string }> }) {
  const me = await requirePerm('insights');
  const sp = await searchParams;
  const r = resolveRange(sp.range ?? 'month', sp.from, sp.to);
  const [d, assistant] = await Promise.all([apiGet<Data>(`/insights/properties?from=${r.from}&to=${r.to}`), apiGet<{ enabled: boolean }>('/assistant/status')]);
  if (!d) return <main className="p-4 text-sm text-muted lg:p-0">The AI Analytics figures could not be loaded. Please refresh the page.</main>;

  const sel = d.properties.find((p) => p.code === sp.p) ?? d.properties[0];
  const [pc, wash] = COLOR[sel.code];
  const today = istToday();
  const days = d.properties[0]?.daily.length ?? 0;
  const keep = { range: r.key, from: r.key === 'custom' ? r.from : undefined, to: r.key === 'custom' ? r.to : undefined };
  const href = (code: string) => `/ai-analytics?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(keep).filter(([, v]) => v)) as Record<string, string>), p: code })}`;
  const rangeText = `${fmtDay(r.from)}${r.from !== r.to ? ` – ${fmtDay(r.to)}` : ''}`;
  const coaster: CoasterDay[] = sel.daily.map((x, i) => ({
    date: x.date,
    label: x.date === today ? 'Today' : fmtDay(x.date).replace(/ \w+$/, (m) => (x.date.endsWith('-01') || i === 0 ? m : '')),
    value: x.value,
    prev: x.prev,
    prevDate: x.prevDate ?? undefined,
    running: x.running,
    parts: [
      { label: sel.parts[0].label, value: x.tickets },
      { label: 'Food & Beverage', value: x.fnb },
      ...(sel.code === 'WW' ? [{ label: 'Retail shops', value: x.retail }] : []),
    ],
  }));
  const monthName = new Date(`${sel.month.month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', timeZone: 'UTC' });
  const ratio = sel.weekendAvg && sel.weekdayAvg ? sel.weekendAvg / sel.weekdayAvg : null;
  const maxMentions = Math.max(1, ...(sel.survey?.themes.map((t) => t.mentions) ?? [1]));
  const canTargets = can(me, 'notify');

  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-[13px] text-muted">
          Pick a property and a period. The AI reads that period’s numbers, Google reviews and survey feedback, and writes what matters. <span className="font-mono">{rangeText}</span> vs the {days} days before.
        </p>
        <RangeTabs ranges={RANGES} current={r.key} base="/ai-analytics" extra={{ p: sel.code }} />
      </div>

      {/* The three properties, as park entry tickets */}
      <nav aria-label="Choose a property" className="grid gap-4 md:grid-cols-3">
        {d.properties.map((p) => {
          const on = p.code === sel.code;
          return (
            <Link
              key={p.code}
              href={href(p.code)}
              scroll={false}
              aria-current={on ? 'true' : undefined}
              className={`vgp-ticket relative grid grid-cols-[minmax(0,1fr)_92px] rounded-[18px] bg-card transition duration-300 ${on ? '-translate-y-1 opacity-100' : 'opacity-60 hover:-translate-y-0.5 hover:opacity-90'}`}
              style={{ ['--p' as string]: COLOR[p.code][0], ['--wash' as string]: COLOR[p.code][1] }}
            >
              <div className="min-w-0 px-5 py-4">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.14em]" style={{ color: 'var(--p)' }}>
                  {p.kind}
                </div>
                <div className={`${DISPLAY} mb-3 mt-1 text-[22px] font-semibold leading-tight tracking-tight`}>{p.name}</div>
                <div className="font-mono text-[28px] leading-none tracking-tighter">{fmtINRShort(p.total)}</div>
                <div className="mt-2 truncate text-[12.5px] text-muted">{p.google ? `${p.google.rating} ★ · ${p.google.total.toLocaleString('en-IN')} reviews` : 'Google profile not verified'}</div>
              </div>
              <div className="relative grid place-content-center justify-items-center gap-0.5 border-l-2 border-dashed border-line px-1 py-3">
                <span className="vgp-hole absolute left-1/2 top-4 -ml-[7px] h-3.5 w-3.5 rounded-full bg-background" />
                <b className={`font-mono text-[21px] font-semibold tracking-tighter ${tone(p.change)}`}>{p.change == null ? '—' : sign(p.change)}</b>
                <small className="text-center text-[10.5px] leading-tight text-muted">
                  {p.comparable ? (
                    <>
                      vs the {days}
                      <br />
                      days before
                    </>
                  ) : (
                    <>
                      history starts
                      <br />
                      {p.historyFrom ? fmtDay(p.historyFrom) : 'later'}
                    </>
                  )}
                </small>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Briefing + numbers */}
      <section key={`b${sel.code}`} className="vgp-rise grid gap-8 rounded-[24px] border border-line bg-card p-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:p-8" style={{ ['--p' as string]: pc, ['--wash' as string]: wash }}>
        <div>
          <Eyebrow dot>
            AI read · {sel.name} · {d.briefTo >= d.briefFrom ? `${fmtDay(d.briefFrom)}${d.briefFrom !== d.briefTo ? ` – ${fmtDay(d.briefTo)}` : ''}` : rangeText}
          </Eyebrow>
          {sel.brief ? (
            <>
              <h2 className={`${DISPLAY} mb-5 mt-3 text-[26px] font-semibold leading-[1.12] tracking-[-0.025em] [text-wrap:balance] lg:text-[32px]`}>
                <Rich text={sel.brief.headline} />
              </h2>
              <div className="grid gap-3.5">
                {(
                  [
                    ['Going well', sel.brief.good, 'text-emerald-600 dark:text-emerald-400'],
                    ['Watch', sel.brief.watch, 'text-rose-600 dark:text-rose-400'],
                    ['Try next', sel.brief.next, ''],
                  ] as const
                ).map(([t, items, cls]) => (
                  <div key={t} className="grid gap-3 border-t border-line pt-3.5 sm:grid-cols-[104px_minmax(0,1fr)]">
                    <h3 className={`pt-0.5 font-mono text-[11px] uppercase tracking-[0.12em] ${cls}`} style={cls ? undefined : { color: 'var(--p)' }}>
                      {t}
                    </h3>
                    <ul className="grid gap-1.5 text-[14px] leading-relaxed">
                      {items.map((x) => (
                        <li key={x}>
                          <Rich text={x} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[11.5px] text-muted">
                Written {sel.brief.day === today ? 'today' : `on ${fmtDay(sel.brief.day)}`} {sel.brief.source === 'ai' ? 'by AI from the dashboard’s totals' : 'from the dashboard’s totals (the AI could not write it; it tries again within the hour)'} · covers {fmtDay(sel.brief.from)}
                {sel.brief.from !== sel.brief.to ? ` – ${fmtDay(sel.brief.to)}` : ''}
                {sel.comparable ? `, against the ${days} days before` : ', no earlier period to compare with'}
                {d.to >= today ? ' (today is left out until it is over)' : ''}.
              </p>
            </>
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-line p-5 text-[14px] text-muted">
              {d.briefTo < d.briefFrom
                ? 'The AI read needs at least one finished day. Pick Yesterday or a longer period.'
                : d.writing.includes(sel.code)
                  ? `The AI is reading ${sel.name}’s figures for ${fmtDay(d.briefFrom)}${d.briefFrom !== d.briefTo ? ` – ${fmtDay(d.briefTo)}` : ''}. This page updates by itself in a few seconds.`
                  : 'The AI read needs an Anthropic API key on the server. The numbers on this page work without it.'}
              {d.writing.includes(sel.code) && <AutoRefresh seconds={12} />}
            </div>
          )}
        </div>

        <div className="grid content-start">
          <Eyebrow>The numbers · {rangeText}</Eyebrow>
          <div className="mt-1.5">
            <Row label="Revenue" value={fmtINRShort(sel.total)} note={sel.comparable ? sign(sel.change) || undefined : 'no earlier data'} noteClass={tone(sel.change)} />
            {sel.parts.map((p) => (
              <Row key={p.label} label={`· ${p.label}`} value={p.label === 'Food & Beverage' && !d.fnb.mapped ? '—' : fmtINRShort(p.value)} note={p.label === 'Food & Beverage' && d.fnb.mapped < d.fnb.outlets ? `${d.fnb.mapped}/${d.fnb.outlets} outlets mapped` : undefined} />
            ))}
            <Row label="Best day" value={sel.best ? fmtINRShort(sel.best.value) : '—'} note={sel.best ? fmtDay(sel.best.date) : undefined} />
            <Row label="Weekend day, average" value={sel.weekendAvg != null ? fmtINRShort(sel.weekendAvg) : '—'} note={ratio ? `${ratio.toFixed(1)}× a weekday` : undefined} />
            <Row label="Weekday, average" value={sel.weekdayAvg != null ? fmtINRShort(sel.weekdayAvg) : '—'} />
            <Row label="Google rating" value={sel.google ? `${sel.google.rating} ★` : '—'} note={sel.google ? `${sel.google.new90} new in 90 days` : 'not verified'} />
          </div>
          <div className="mt-5">
            <Eyebrow>{monthName}</Eyebrow>
            {sel.month.target ? (
              <>
                <div className="mb-1.5 mt-2 h-2 overflow-hidden rounded bg-subtle">
                  <div className="h-full rounded" style={{ width: `${Math.min(100, (sel.month.actual / sel.month.target) * 100)}%`, background: 'var(--p)' }} />
                </div>
                <p className="text-[12px] text-muted">
                  {fmtINRShort(sel.month.actual)} of the {fmtINRShort(sel.month.target)} target
                  {sel.month.forecast != null ? ` · heading for about ${fmtINRShort(sel.month.forecast)}` : ''}
                </p>
              </>
            ) : (
              <p className="mt-2 text-[12px] text-muted">
                {fmtINRShort(sel.month.actual)} so far{sel.month.forecast != null ? `, heading for about ${fmtINRShort(sel.month.forecast)}` : ''}. No target set for {monthName}
                {canTargets ? (
                  <>
                    {' '}
                    –{' '}
                    <Link href="/insights" className="underline underline-offset-2 hover:text-foreground">
                      set one on Insights
                    </Link>
                  </>
                ) : null}
                .
              </p>
            )}
          </div>
        </div>
      </section>

      <div key={`p${sel.code}`} className="vgp-rise grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" style={{ ['--p' as string]: pc }}>
        <CardShell
          base="rounded-[24px] border border-line bg-card p-5 lg:p-6"
          label="Day by day"
          head={
            <div>
              <h2 className={`${DISPLAY} text-[18px] font-semibold tracking-tight`}>Day by day</h2>
              <p className="text-[12.5px] text-muted">The track is this period; the dashed line is the {days} days before. Point at a day for the split.</p>
            </div>
          }
        >
          <CoasterChart data={coaster} prevLabel={`Previous ${days} days`} height={300} />
        </CardShell>

        <CardShell
          base="rounded-[24px] border border-line bg-card p-5 lg:p-6"
          label="What visitors say"
          head={<h2 className={`${DISPLAY} text-[18px] font-semibold tracking-tight`}>What visitors say</h2>}
        >
          <p className="-mt-2 mb-3 text-[12.5px] text-muted">
            {sel.survey ? `Survey ${sel.survey.from ? `${fmtDay(sel.survey.from)} – ${fmtDay(sel.survey.to ?? sel.survey.from)}` : ''} · ${sel.survey.responses} responses` : 'No survey uploaded for this property yet'}
            {sel.google ? ' · Google' : ''}
          </p>
          {sel.google && (
            <div className="mb-2 flex items-center gap-3">
              <b className={`${DISPLAY} text-[40px] font-semibold leading-none`}>{sel.google.rating}</b>
              <span className="text-[12.5px] leading-snug text-muted">
                ★ on Google · {sel.google.total.toLocaleString('en-IN')} reviews
                <br />
                {sel.google.new90} new in 90 days, {sel.google.unanswered90} not answered
              </span>
            </div>
          )}
          {sel.survey?.nps != null && (
            <p className="mb-1 text-[13px] text-muted">
              Recommendation score (NPS): <b className="font-mono font-medium text-foreground">{sel.survey.nps}</b>
            </p>
          )}
          <div>
            {(sel.survey?.themes ?? []).slice(0, 5).map((t) => {
              const n = Math.max(1, Math.round((t.mentions / maxMentions) * 5));
              return (
                <div key={t.theme} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-2 text-[13.5px] last:border-0" title={t.summary}>
                  <span>{t.theme}</span>
                  <span className="inline-flex gap-[3px]" role="img" aria-label={`${t.mentions} mentions`}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <i key={i} className="h-3.5 w-1 rounded-sm" style={{ background: i <= n ? 'var(--p)' : 'var(--subtle)' }} />
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          {sel.survey && sel.survey.ratings.length > 0 && (
            <p className="mt-2 text-[12.5px] text-muted">
              Rated highest: {sel.survey.ratings.slice(0, 2).map((x) => `${x.question} ${x.average.toFixed(1)}/${x.outOf}`).join(' · ')}
            </p>
          )}
          {sel.google?.lowReview ? (
            <p className="mt-3 rounded-2xl bg-subtle px-3.5 py-3 text-[13px] text-muted">
              Latest {sel.google.lowReview.stars} ★ review ({fmtDay(sel.google.lowReview.date)}): <span className="text-foreground">“{sel.google.lowReview.text}”</span>
            </p>
          ) : !sel.google ? (
            <p className="mt-3 rounded-2xl bg-subtle px-3.5 py-3 text-[13px] text-muted">The Google profile is not verified yet, so its reviews can’t be read. Once verified, they appear here.</p>
          ) : null}
          {sel.survey && (
            <>
              <DetailTable
                title="Every complaint theme in the survey"
                columns={[{ label: 'Theme' }, { label: 'Mentions', num: true }, { label: 'What visitors say' }]}
                rows={sel.survey.themes.map((t) => [t.theme, t.mentions, <span key="s" className="text-muted">{t.summary}</span>])}
              />
              <DetailTable
                title="Highest-rated parts of the visit"
                columns={[{ label: 'Question' }, { label: 'Average', num: true }]}
                rows={sel.survey.ratings.map((x) => [x.question, `${x.average.toFixed(1)} / ${x.outOf}`])}
                note={`From ${sel.survey.fileName}.`}
              />
            </>
          )}
        </CardShell>
      </div>

      <section key={`a${sel.code}`} className="rounded-[24px] border border-line bg-card p-5 lg:p-6" style={{ ['--p' as string]: pc }}>
        <h2 className={`${DISPLAY} text-[18px] font-semibold tracking-tight`}>
          Ask about <span style={{ color: 'var(--p)' }}>{sel.name}</span>
        </h2>
        <AssistantChat enabled={!!assistant?.enabled} suggestions={[...ASKS[sel.code]]} context={`(About ${sel.name} only.)`} placeholder={`Ask about ${sel.name}: revenue, days, outlets…`} />
      </section>
    </main>
  );
}
