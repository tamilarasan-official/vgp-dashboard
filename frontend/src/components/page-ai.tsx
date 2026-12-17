import { apiGet, fmtDateTime } from '@/lib/api';
import { fmtDay } from '@/lib/dates';
import { AutoRefresh } from './auto-refresh';
import { CardShell } from './card-shell';

type Read = { headline: string; good: string[]; watch: string[]; next: string[] };
type Res = { page: string; from: string; to: string; read: Read | null; source: string | null; at: string | null; writing: boolean; reason?: string };

/** *phrase* = highlighted, **text** = bold. Plain text otherwise; no HTML is injected. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <b key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </b>
        ) : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? (
          <em key={i} className="not-italic text-accent">
            {p.slice(1, -1)}
          </em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** AI analysis card at the top of a page; written in the background and cached for the period. */
export async function PageAi({ page, from, to, title = 'AI analysis' }: { page: 'crm' | 'reviews' | 'feedback' | 'hr' | 'tally'; from?: string; to?: string; title?: string }) {
  const q = new URLSearchParams({ page, ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const d = await apiGet<Res>(`/insights/page-ai?${q}`);
  if (!d) return null;
  const r = d.read;
  const cols: [string, string[], string][] = r
    ? [
        ['Going well', r.good, 'text-emerald-600 dark:text-emerald-400'],
        ['Watch', r.watch, 'text-rose-600 dark:text-rose-400'],
        ['Do this week', r.next, 'text-accent'],
      ]
    : [];
  return (
    <CardShell
      label={title}
      head={
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-md bg-gradient-to-r from-violet-500 to-blue-500 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">AI</span>
          <h2 className="text-[19px] font-normal leading-tight">{title}</h2>
          <span className="text-xs text-muted">
            {page === 'feedback' ? 'latest survey reports' : `${fmtDay(d.from)} – ${fmtDay(d.to)}`}
          </span>
        </div>
      }
    >
      {r ? (
        <>
          <p className="max-w-4xl text-[19px] font-light leading-snug tracking-tight">
            <Rich text={r.headline} />
          </p>
          {cols.some(([, items]) => items.length) && (
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {cols.map(([label, items, cls]) => (
                <div key={label} className="rounded-2xl border border-line bg-subtle/50 p-4">
                  <h3 className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${cls}`}>{label}</h3>
                  <ul className="mt-2 space-y-1.5 text-[13.5px] leading-relaxed">
                    {items.map((x) => (
                      <li key={x}>
                        <Rich text={x} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted">
            {d.source === 'ai' ? 'Written by AI from this page’s figures' : 'AI not available'}
            {d.at ? ` · ${fmtDateTime(d.at)}` : ''} · check important figures before acting.
          </p>
        </>
      ) : d.writing ? (
        <p className="text-sm text-muted">
          The AI is reading this page’s figures. This updates by itself in a few seconds.
          <AutoRefresh seconds={12} />
        </p>
      ) : (
        <p className="text-sm text-muted">{d.reason ?? 'The AI analysis needs an Anthropic API key on the server.'}</p>
      )}
    </CardShell>
  );
}
