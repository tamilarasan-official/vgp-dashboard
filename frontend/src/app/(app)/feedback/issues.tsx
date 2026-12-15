import { apiGet, can, getMe } from '@/lib/api';
import { fmtDay } from '@/lib/dates';
import { Card } from '@/components/ui';
import { ReadAgain } from './read-again';

type Issues = {
  range: { from: string; to: string };
  repeatCount: number;
  themes: { theme: string; label: string; negatives: number; positives: number; serious: number; reports: number; previous: number; repeating: boolean; summary: string | null }[];
  reports: { uploadId: number | null; title: string; text: string; source: string; periodTo: string; data: { ratings?: { question: string; average: number; outOf: number; answers: number }[]; nps?: number | null } }[];
};

/** What visitors complain about, counted by topic from the uploaded reports and Google reviews. */
export async function IssuesCard() {
  const [d, me] = await Promise.all([apiGet<Issues>('/insights/issues'), getMe()]);
  if (!d || (!d.themes.length && !d.reports.length)) return null;
  const bad = d.themes.filter((t) => t.negatives);
  const max = Math.max(1, ...bad.map((t) => t.negatives));
  const last = d.reports[0];
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
      <Card title="What visitors complain about" right={<span className="text-xs text-muted">{fmtDay(d.range.from)} – {fmtDay(d.range.to)}</span>}>
        {!bad.length ? <p className="text-sm text-muted">No complaints found in the comments.</p> : (
          <ul className="space-y-4">
            {bad.map((t) => (
              <li key={t.theme}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{t.label}</span>
                  {t.serious > 0 && <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-400">{t.serious} serious</span>}
                  {t.repeating && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">Repeating{t.reports > 1 ? ` in ${t.reports} reports` : ''}</span>}
                  <span className="ml-auto tabular-nums">{t.negatives}</span>
                </div>
                <div className="hatch mt-1.5 h-2 overflow-hidden rounded-full"><div className="h-full rounded-full bg-rose-500" style={{ width: `${(t.negatives / max) * 100}%` }} /></div>
                {t.summary && <p className="mt-1.5 text-[13px] text-muted">{t.summary}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-5 text-xs text-muted">Counted from written comments. “Repeating” means {d.repeatCount} complaints or more. Names, phone numbers and emails are left out.</p>
      </Card>
      {last && (
        <Card title="Latest report" right={last.uploadId && (can(me, 'feedback.upload') || can(me, 'notify')) ? <ReadAgain id={last.uploadId} /> : null}>
          <p className="break-words text-sm font-medium">{last.title}</p>
          <p className="mt-1 text-sm text-muted">{last.text}</p>
          {last.source === 'basic' && !!last.data.ratings?.length && <p className="mt-2 text-xs text-muted">Sorted by key words only, because AI was not available. “Read again” gives a better result once it is.</p>}
          {last.data.nps != null && <p className="mt-4 text-sm">Recommendation score (NPS): <b>{last.data.nps > 0 ? '+' : ''}{last.data.nps}</b></p>}
          {!!last.data.ratings?.length && (
            <ul className="mt-3">
              {last.data.ratings.slice(0, 12).map((r) => (
                <li key={r.question} className="flex justify-between gap-3 border-t border-line py-2 text-sm">
                  <span className="text-muted">{r.question}</span>
                  <span className="shrink-0 tabular-nums">{r.average.toFixed(1)} / {r.outOf}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
