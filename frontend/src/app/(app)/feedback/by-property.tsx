import Link from 'next/link';
import { apiGet, can, fmtDateTime, getMe } from '@/lib/api';
import { fmtDay } from '@/lib/dates';
import { Card } from '@/components/ui';
import { DetailTable } from '@/components/detail-table';
import { ReadAgain } from './read-again';

type Theme = { theme: string; label: string; negatives: number; positives: number; serious: number; summary: string | null; previous: number | null };
type Report = {
  uploadId: number;
  fileName: string;
  from: string | null;
  to: string | null;
  uploadedAt: string;
  uploadedBy: string;
  responses: number;
  summary: string | null;
  source: string | null;
  nps: number | null;
  comments: number;
  ratings: { question: string; average: number; outOf: number; answers: number }[];
  themes: Theme[];
  wishes: { label: string; count: number }[];
  choices: { question: string; kind: 'issue' | 'wish' | 'info'; answers: number; options: { label: string; count: number; none: boolean }[] }[];
};
type Prop = {
  code: 'WW' | 'IR' | 'VEL';
  name: string;
  latest: Report | null;
  previous: { uploadId: number; from: string | null; to: string | null; nps: number | null; responses: number } | null;
  history: { uploadId: number; fileName: string; from: string | null; to: string | null; uploadedAt: string; uploadedBy: string; responses: number; nps: number | null; complaints: number; chosen: boolean }[];
};

const COLOR = { WW: 'var(--p-ww)', IR: 'var(--p-ir)', VEL: 'var(--p-vel)' } as const;
const period = (r: { from: string | null; to: string | null }) => (r.from || r.to ? `${fmtDay(r.from ?? r.to!)}${r.to && r.to !== r.from ? ` – ${fmtDay(r.to)}` : ''}` : 'period not given');
const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`;
/** Rating questions often read "How would you rate …? [Bowling]" – keep the part in brackets. */
const short = (q: string) => q.replace(/^.*\[(.+)\]\s*$/, '$1');

/** Feedback page: Wonder World, Ice Rink and Velocity each with their own latest survey report. */
export async function FeedbackByProperty({ selected }: { selected?: string }) {
  const [d, me] = await Promise.all([apiGet<{ properties: Prop[] }>('/insights/feedback/properties'), getMe()]);
  if (!d) return null;
  const sel = d.properties.find((p) => p.code === selected) ?? d.properties.find((p) => p.latest) ?? d.properties[0];
  const canRead = can(me, 'feedback.upload') || can(me, 'notify');
  const L = sel.latest;
  const npsDelta = L?.nps != null && sel.previous?.nps != null ? L.nps - sel.previous.nps : null;
  const bad = (L?.themes ?? []).filter((t) => t.negatives);
  const max = Math.max(1, ...bad.map((t) => t.negatives));
  const ratings = [...(L?.ratings ?? [])].sort((a, b) => b.average / b.outOf - a.average / a.outOf);

  return (
    <div className="space-y-4">
      {/* one card per property */}
      <nav aria-label="Choose a property" className="grid gap-4 lg:grid-cols-3">
        {d.properties.map((p) => {
          const on = p.code === sel.code;
          const top = (p.latest?.themes ?? []).filter((t) => t.negatives).sort((a, b) => b.negatives - a.negatives).slice(0, 3);
          const dn = p.latest?.nps != null && p.previous?.nps != null ? p.latest.nps - p.previous.nps : null;
          return (
            <Link
              key={p.code}
              href={`/feedback?p=${p.code}`}
              scroll={false}
              aria-current={on ? 'true' : undefined}
              className={`surface block rounded-[26px] border p-5 transition ${on ? 'border-[color:var(--p)] shadow-[0_0_0_1px_var(--p)_inset]' : 'border-line opacity-80 hover:opacity-100'}`}
              style={{ ['--p' as string]: COLOR[p.code] }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[17px] font-medium">
                  <i className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--p)' }} />
                  {p.name}
                </span>
                {p.latest?.nps != null && (
                  <span className="text-right text-xs text-muted">
                    NPS <b className="text-base font-semibold text-foreground tabular-nums">{signed(p.latest.nps)}</b>
                    {dn != null && dn !== 0 && <span className={`ml-1 ${dn > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{dn > 0 ? '▲' : '▼'}{Math.abs(dn)}</span>}
                  </span>
                )}
              </div>
              {p.latest ? (
                <>
                  <p className="mt-1 text-xs text-muted">
                    {period(p.latest)} · {p.latest.responses} responses · uploaded {fmtDateTime(p.latest.uploadedAt)}
                  </p>
                  <ul className="mt-3 space-y-1.5 text-[13px]">
                    {top.length ? (
                      top.map((t) => (
                        <li key={t.theme} className="flex justify-between gap-3">
                          <span className="truncate">{t.label}</span>
                          <span className="tabular-nums text-muted">{t.negatives}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-muted">No complaints found in the comments.</li>
                    )}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-[13px] text-muted">No report uploaded for {p.name} yet.</p>
              )}
            </Link>
          );
        })}
      </nav>

      {L ? (
        <div className="grid items-start gap-4 xl:grid-cols-[1.5fr_1fr]" style={{ ['--p' as string]: COLOR[sel.code] }}>
          <Card title={`What ${sel.name} visitors complain about`} right={<span className="text-xs text-muted">{period(L)}</span>}>
            {L.summary && <p className="mb-4 rounded-2xl bg-subtle px-4 py-3 text-[13px] text-muted">{L.summary}</p>}
            {!bad.length ? (
              <p className="text-sm text-muted">No complaints found in the comments.</p>
            ) : (
              <ul className="conly space-y-4">
                {bad.map((t) => (
                  <li key={t.theme}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{t.label}</span>
                      {t.serious > 0 && <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-400">{t.serious} serious</span>}
                      {t.previous != null && t.previous !== t.negatives && (
                        <span className={`text-xs ${t.negatives > t.previous ? 'text-rose-500' : 'text-emerald-500'}`}>
                          {t.negatives > t.previous ? '▲' : '▼'} from {t.previous} last report
                        </span>
                      )}
                      <span className="ml-auto tabular-nums">{t.negatives}</span>
                    </div>
                    <div className="hatch mt-1.5 h-2 overflow-hidden rounded-full">
                      <div className="h-full rounded-full" style={{ width: `${(t.negatives / max) * 100}%`, background: 'var(--p)' }} />
                    </div>
                    {t.summary && <p className="mt-1.5 text-[13px] text-muted">{t.summary}</p>}
                  </li>
                ))}
              </ul>
            )}
            <DetailTable
              title={`Every topic in the ${sel.name} report`}
              columns={[{ label: 'Topic' }, { label: 'Complaints', num: true }, { label: 'Last report', num: true }, { label: 'Praise', num: true }, { label: 'Serious', num: true }, { label: 'What visitors say' }]}
              rows={L.themes.map((t) => [t.label, t.negatives, t.previous ?? '–', t.positives, t.serious || '–', <span key="s" className="text-muted">{t.summary ?? ''}</span>])}
              note={`${L.comments} written comments read from ${L.responses} responses. Names, phone numbers and emails are left out.`}
            />
            {L.choices.map((c) => (
              <DetailTable
                key={c.question}
                title={`${c.kind === 'issue' ? 'Issues ticked' : c.kind === 'wish' ? 'Wishes ticked' : 'Visitors'} · ${c.question}`}
                columns={[{ label: 'Answer' }, { label: 'Visitors', num: true }, { label: 'Share', num: true }]}
                rows={c.options.map((o) => [o.none && c.kind !== 'info' ? <span key="n" className="text-muted">{o.label} (not counted)</span> : o.label, o.count, `${((o.count / c.answers) * 100).toFixed(0)}%`])}
              />
            ))}
            <p className="mt-4 text-xs text-muted">
              Counted from written comments and ticked issues (not “No issues” or wishes) in {L.fileName}
              {sel.previous ? `, compared with the report for ${period(sel.previous)}` : ''}.
            </p>
          </Card>

          <Card title="Ratings and recommendation" right={canRead ? <ReadAgain id={L.uploadId} /> : null}>
            {L.nps != null && (
              <p className="text-sm">
                Recommendation score (NPS): <b className="text-lg tabular-nums">{signed(L.nps)}</b>
                {npsDelta != null && npsDelta !== 0 && (
                  <span className={`ml-2 text-xs ${npsDelta > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {npsDelta > 0 ? '▲' : '▼'} {Math.abs(npsDelta)} vs last report
                  </span>
                )}
              </p>
            )}
            {ratings.length ? (
              <ul className="conly mt-3">
                {ratings.slice(0, 10).map((r) => (
                  <li key={r.question} className="border-t border-line py-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">{short(r.question)}</span>
                      <span className="shrink-0 tabular-nums">
                        {r.average.toFixed(1)} / {r.outOf}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div className="h-full rounded-full" style={{ width: `${(r.average / r.outOf) * 100}%`, background: 'var(--p)' }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">No rating questions found in this report.</p>
            )}
            {L.wishes.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="text-sm font-medium">Visitors ask for</h3>
                <p className="text-xs text-muted">From “what would bring you back” answers. These are wishes, not complaints.</p>
                <ul className="mt-2 space-y-1.5 text-[13px]">
                  {L.wishes.slice(0, 6).map((w) => (
                    <li key={w.label} className="flex justify-between gap-3">
                      <span>{w.label}</span>
                      <span className="tabular-nums text-muted">{w.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <DetailTable
              title="Every rating question"
              columns={[{ label: 'Question' }, { label: 'Average', num: true }, { label: 'Answers', num: true }]}
              rows={ratings.map((r) => [r.question, `${r.average.toFixed(1)} / ${r.outOf}`, r.answers])}
            />
            {L.source === 'basic' && <p className="mt-3 text-xs text-muted">Sorted by key words only, because AI was not available. “Read again” gives a better result once it is.</p>}
          </Card>

          <div className="xl:col-span-2">
            <Card title={`${sel.name} reports`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px] tabular-nums">
                  <thead className="text-left text-[11.5px] uppercase tracking-wide text-muted">
                    <tr>
                      <th className="border-b border-line pb-2 font-medium">Period</th>
                      <th className="border-b border-line pb-2 font-medium">File</th>
                      <th className="border-b border-line pb-2 text-right font-medium">Responses</th>
                      <th className="border-b border-line pb-2 text-right font-medium">NPS</th>
                      <th className="border-b border-line pb-2 text-right font-medium">Complaints</th>
                      <th className="border-b border-line pb-2 text-right font-medium">Uploaded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.history.map((h) => (
                      <tr key={h.uploadId} className="border-b border-line/60">
                        <td className="py-2 pr-3">{period(h)}</td>
                        <td className="py-2 pr-3">
                          <a href={`/files/${h.uploadId}`} className="text-accent hover:underline">
                            {h.fileName}
                          </a>
                          {!h.chosen && <span className="ml-1.5 text-[11px] text-muted">(property guessed from the file name)</span>}
                        </td>
                        <td className="py-2 pr-3 text-right">{h.responses}</td>
                        <td className="py-2 pr-3 text-right">{h.nps == null ? '–' : signed(h.nps)}</td>
                        <td className="py-2 pr-3 text-right">{h.complaints}</td>
                        <td className="py-2 text-right text-muted">
                          {fmtDateTime(h.uploadedAt)} · {h.uploadedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <p className="rounded-[26px] border border-dashed border-line bg-card p-8 text-center text-sm text-muted">No report uploaded for {sel.name} yet. Use the {sel.name} box below to upload it.</p>
      )}
    </div>
  );
}
