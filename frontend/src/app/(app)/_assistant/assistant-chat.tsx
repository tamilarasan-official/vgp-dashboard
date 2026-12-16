'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { askAssistant, type Turn } from './actions';

const SUGGESTIONS = [
  'This month vs last month revenue',
  'Wonder World F&B: this month vs last month',
  'Which F&B outlet grew the most this week?',
  'Missed calls by property this week',
];

/** Minimal, safe markdown: **bold**, bullet lists, pipe tables, paragraphs. No HTML is injected. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <b key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </b>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function Answer({ text }: { text: string }) {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={`t${i}`} className="my-2 overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr>
                {head?.map((c, j) => (
                  <th key={j} className={`border-b border-line pb-1.5 font-medium text-muted ${j ? 'text-right' : 'text-left'}`}>
                    <Inline text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, k) => (
                <tr key={k} className="border-b border-line/60 last:border-0">
                  {r.map((c, j) => (
                    <td key={j} className={`py-1.5 tabular-nums ${j ? 'text-right' : ''}`}>
                      <Inline text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      out.push(
        <ul key={`u${i}`} className="my-1.5 space-y-1 pl-4">
          {items.map((t, j) => (
            <li key={j} className="list-disc marker:text-muted">
              <Inline text={t} />
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    if (line.trim()) {
      const h = line.replace(/^#{1,6}\s+/, '');
      out.push(
        <p key={`p${i}`} className={`my-1 ${h !== line ? 'font-semibold text-foreground' : ''}`}>
          <Inline text={h} />
        </p>,
      );
    }
    i++;
  }
  return <div className="text-[13px] leading-relaxed text-muted">{out}</div>;
}

export function AssistantChat({ enabled, suggestions = SUGGESTIONS, context, placeholder = 'Ask about revenue, outlets, leads, staff…' }: { enabled: boolean; suggestions?: string[]; context?: string; placeholder?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [turns, pending]);

  const send = (text: string) => {
    const question = text.trim();
    if (!question || pending || !enabled) return;
    setError('');
    setQ('');
    const history = turns;
    setTurns([...history, { role: 'user', text: question }]);
    start(async () => {
      const r = await askAssistant(context ? `${context} ${question}` : question, history);
      if (r.ok) setTurns((t) => [...t, { role: 'assistant', text: r.answer }]);
      else {
        setError(r.error);
        setTurns((t) => t.slice(0, -1));
        setQ(question);
      }
    });
  };

  return (
    <div className="mt-4">
      {turns.length > 0 && (
        <div className="no-scrollbar mb-3 max-h-[420px] space-y-3 overflow-y-auto rounded-2xl border border-line bg-background p-3">
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-foreground px-3.5 py-2 text-[13px] text-background">
                {t.text}
              </div>
            ) : (
              <div key={i} className="max-w-full rounded-2xl rounded-bl-md border border-line bg-subtle px-3.5 py-2.5">
                <Answer text={t.text} />
              </div>
            ),
          )}
          {pending && (
            <div className="flex w-fit items-center gap-2 rounded-2xl border border-line bg-subtle px-3.5 py-2.5 text-xs text-muted">
              <span className="flex gap-1">
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.3s]" />
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.15s]" />
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" />
              </span>
              Checking the numbers…
            </div>
          )}
          <div ref={end} />
        </div>
      )}

      {turns.length === 0 && enabled && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => send(s)} disabled={pending} className="rounded-full border border-line px-3 py-1.5 text-left text-xs text-muted hover:border-accent/50 hover:text-foreground">
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">{error}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(q);
        }}
        className="flex h-12 items-center gap-2 rounded-full border border-line bg-background pl-4 pr-1.5 focus-within:border-accent"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          disabled={!enabled || pending}
          maxLength={1000}
          placeholder={enabled ? placeholder : 'Assistant not set up yet (needs an Anthropic API key)'}
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted/70 disabled:cursor-not-allowed"
        />
        {turns.length > 0 && !pending && (
          <button type="button" onClick={() => setTurns([])} title="New conversation" className="rounded-full px-2 py-1 text-[11px] text-muted hover:text-foreground">
            Clear
          </button>
        )}
        <button type="submit" disabled={!enabled || pending || !q.trim()} aria-label="Ask" className="grid h-9 w-9 place-items-center rounded-full bg-foreground text-background disabled:opacity-40">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 12 20 4l-6 16-2-7z" />
          </svg>
        </button>
      </form>
      <p className="mt-2 px-1 text-[10.5px] text-muted/80">Answers are generated by AI from the dashboard’s totals – check important figures on the detail pages.</p>
    </div>
  );
}
