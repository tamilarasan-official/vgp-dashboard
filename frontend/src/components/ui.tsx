import Link from 'next/link';

/* Shared dashboard building blocks (server components, plain SVG charts, no chart library). */

export const SOURCES = {
  semnox: { label: 'Semnox', cls: 'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300' },
  funsquare: { label: 'FunSquare', cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' },
  petpooja: { label: 'Petpooja F&B', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300' },
  retail: { label: 'Petpooja Retail', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  zoho: { label: 'Zoho CRM', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  greythr: { label: 'greytHR', cls: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300' },
  tally: { label: 'Tally', cls: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
  tm: { label: 'Thought Metrics', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300' },
  gbp: { label: 'Google Business', cls: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
} as const;
export type SourceKey = keyof typeof SOURCES;

export const PALETTE = ['#5b5bf0', '#4fa3f7', '#3dd6b0', '#8b7cf6', '#f59e0b', '#ef4f6b', '#14b8a6', '#a3a3f7', '#f97316', '#64748b'];

export function SourceTag({ s }: { s: SourceKey }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SOURCES[s].cls}`}>{SOURCES[s].label}</span>;
}

export function Card({ title, sources, right, children, className = '' }: { title?: React.ReactNode; sources?: SourceKey[]; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            {title && <h2 className="font-semibold">{title}</h2>}
            {sources && (
              <div className="mt-1 flex flex-wrap gap-1">
                {sources.map((s) => (
                  <SourceTag key={s} s={s} />
                ))}
              </div>
            )}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Delta({ value, suffix = 'vs previous period', invert = false, points = false }: { value: number | null; suffix?: string; invert?: boolean; points?: boolean }) {
  if (value == null || !Number.isFinite(value)) return <span className="text-xs text-muted">no earlier data to compare</span>;
  const good = invert ? value < 0 : value >= 0;
  const txt = points ? `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} pts` : `${value >= 0 ? '↑' : '↓'} ${Math.abs(value * 100).toFixed(1)}%`;
  return (
    <span className="text-xs">
      <b className={good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{txt}</b> <span className="text-muted">{suffix}</span>
    </span>
  );
}

export function Kpi({ title, value, sub, sources, live, children, href }: { title: string; value: string; sub?: React.ReactNode; sources?: SourceKey[]; live?: boolean; children?: React.ReactNode; href?: string }) {
  const body = (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card px-5 pt-4 transition hover:border-accent/40">
      <div className="flex items-center justify-between gap-2 text-sm font-semibold">
        {title}
        {live && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">● LIVE</span>}
      </div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      <div className="min-h-4">{sub}</div>
      {sources && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {sources.map((s) => (
            <SourceTag key={s} s={s} />
          ))}
        </div>
      )}
      <div className="mt-auto pt-2">{children}</div>
    </section>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Smooth area sparkline. */
export function Area({ values, color = '#5b5bf0', height = 64, id }: { values: number[]; color?: string; height?: number; id: string }) {
  const w = 300;
  if (values.length < 2) values = [values[0] ?? 0, values[0] ?? 0];
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, height - 4 - (v / max) * (height - 10)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".3" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Small vertical bars (sparkline style). */
export function MiniBars({ values, color = '#3dd6b0', height = 64, highlightLast = false }: { values: number[]; color?: string; height?: number; highlightLast?: boolean }) {
  const max = Math.max(1, ...values);
  const n = Math.max(values.length, 1);
  const bw = 300 / n;
  return (
    <svg viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }}>
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * (height - 4));
        return <rect key={i} x={i * bw + bw * 0.18} y={height - h} width={bw * 0.64} height={h} rx={Math.min(4, bw * 0.3)} fill={highlightLast && i === n - 1 ? '#5b5bf0' : color} />;
      })}
    </svg>
  );
}

/** Labelled vertical bar chart (e.g. daily or hourly). */
export function BarChart({ data, format, color = '#5b5bf0', height = 180 }: { data: { label: string; value: number; title?: string }[]; format: (v: number) => string; color?: string; height?: number }) {
  if (!data.length) return <Empty />;
  const max = Math.max(1, ...data.map((d) => d.value));
  const every = Math.ceil(data.length / 12);
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {data.map((d, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.title ?? d.label}: ${format(d.value)}`}>
            <div className="rounded-t-[4px] transition group-hover:opacity-80" style={{ height: `${Math.max(1, (d.value / max) * 100)}%`, background: color }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[3px] text-[10px] text-muted">
        {data.map((d, i) => (
          <div key={i} className="flex-1 truncate text-center">
            {i % every === 0 ? d.label : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars with label and value. */
export function HBars({ rows, format, color = 'linear-gradient(90deg,#5b5bf0,#8b7cf6)', limit = 8, sub }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string; color?: string; limit?: number; sub?: boolean }) {
  const list = rows.slice(0, limit);
  if (!list.length) return <Empty />;
  const max = Math.max(1, ...list.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {list.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">
              {r.label}
              {sub && r.sub && <span className="ml-1 text-xs text-muted">{r.sub}</span>}
            </span>
            <b className="tabular-nums">{format(r.value)}</b>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Donut with legend. Items with `pending` show in the legend without a slice. */
export function Donut({ items, center, centerSub, format }: { items: { label: string; value: number; pending?: string }[]; center: string; centerSub: string; format: (v: number) => string }) {
  const real = items.filter((i) => !i.pending && i.value > 0);
  const total = real.reduce((a, b) => a + b.value, 0);
  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[180px_1fr]">
      <svg viewBox="0 0 190 190" className="mx-auto w-44">
        <circle cx="95" cy="95" r={r} fill="none" stroke="var(--subtle)" strokeWidth="24" />
        <g transform="rotate(-90 95 95)">
          {real.map((it, i) => {
            const len = total ? (it.value / total) * c : 0;
            const el = <circle key={it.label} cx="95" cy="95" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="24" strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-offset} />;
            offset += len;
            return el;
          })}
        </g>
        <text x="95" y="93" textAnchor="middle" className="fill-foreground" fontSize="19" fontWeight="700">
          {center}
        </text>
        <text x="95" y="112" textAnchor="middle" className="fill-muted" fontSize="11">
          {centerSub}
        </text>
      </svg>
      <ul className="space-y-2.5 text-sm">
        {items.map((it) => {
          const idx = real.indexOf(it);
          return (
            <li key={it.label} className="grid grid-cols-[12px_1fr_auto] items-start gap-2">
              <i className="mt-1.5 h-2.5 w-2.5 rounded-full" style={{ background: it.pending ? 'var(--line)' : PALETTE[idx % PALETTE.length] }} />
              <div>
                {it.label}
                <div className="text-xs text-muted tabular-nums">{it.pending ?? format(it.value)}</div>
              </div>
              <span className="text-xs text-muted tabular-nums">{!it.pending && total ? `${((it.value / total) * 100).toFixed(1)}%` : ''}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Funnel: steps with counts and step-to-step conversion. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  const w = 600;
  const h = 110;
  const ys = steps.map((s) => Math.max(4, (s.value / first) * (h / 2 - 2)));
  const seg = w / Math.max(1, steps.length - 1 || 1);
  const top = ys.map((y, i) => `${i * seg},${h / 2 - y}`);
  const bottom = ys.map((y, i) => `${i * seg},${h / 2 + y}`).reverse();
  return (
    <div>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }}>
        {steps.map((s, i) => (
          <div key={s.label} className={`px-2 ${i ? 'border-l border-dashed border-line' : ''}`}>
            <div className="text-xs text-muted">
              {i + 1}. {s.label}
            </div>
            <div className="my-0.5 text-lg font-bold tabular-nums">{s.value.toLocaleString('en-IN')}</div>
            <span className="rounded-md border border-line px-1.5 py-0.5 text-[11px] tabular-nums">
              {i === 0 ? '100%' : `${steps[i - 1].value ? ((s.value / steps[i - 1].value) * 100).toFixed(1) : '0'}%`}
            </span>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="mt-3 block h-24 w-full">
        <defs>
          <linearGradient id="funnel" x1="0" x2="1">
            <stop offset="0" stopColor="#5b5bf0" />
            <stop offset=".6" stopColor="#4fa3f7" />
            <stop offset="1" stopColor="#3dd6b0" />
          </linearGradient>
        </defs>
        <polygon points={[...top, ...bottom].join(' ')} fill="url(#funnel)" />
      </svg>
    </div>
  );
}

export function Meter({ value, color = '#3dd6b0' }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, background: color }} />
    </div>
  );
}

export function Empty({ text = 'No data for this period' }: { text?: string }) {
  return <p className="py-6 text-center text-sm text-muted">{text}</p>;
}

/** Placeholder for a source that is not connected yet. */
export function Awaiting({ title, source, reason, params }: { title: string; source: SourceKey; reason: string; params: string[] }) {
  return (
    <Card title={title} sources={[source]} right={<span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">AWAITING ACCESS</span>}>
      <p className="text-sm text-muted">{reason}</p>
      <ul className="mt-3 space-y-1 text-xs text-muted">
        {params.map((p) => (
          <li key={p}>• {p}</li>
        ))}
      </ul>
    </Card>
  );
}

/** Range selector rendered as links (keeps other query params). */
export function RangeTabs({ ranges, current, base, extra = {} }: { ranges: readonly { key: string; label: string }[]; current: string; base: string; extra?: Record<string, string | undefined> }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1 text-sm">
      {ranges.map((r) => {
        const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)), range: r.key } as Record<string, string>);
        return (
          <Link key={r.key} href={`${base}?${q}`} className={`rounded-lg px-3 py-1.5 ${r.key === current ? 'bg-accent font-medium text-white' : 'text-muted hover:text-foreground'}`}>
            {r.label}
          </Link>
        );
      })}
    </div>
  );
}
