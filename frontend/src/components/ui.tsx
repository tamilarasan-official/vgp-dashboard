import Link from 'next/link';
import { CardShell } from './card-shell';
import { DetailTable, share } from './detail-table';

/* Shared dashboard building blocks (server components, plain SVG/CSS charts, no chart library).
   Style: dark "device" design - rounded 26px cards, hatched bar tracks, pill tabs. */

export const SOURCES = {
  semnox: { label: 'Semnox', cls: 'border-pink-300 bg-pink-50 text-pink-700 dark:border-pink-900 dark:bg-pink-950/60 dark:text-pink-300' },
  funsquare: { label: 'FunSquare', cls: 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300' },
  petpooja: { label: 'Petpooja F&B', cls: 'border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300' },
  retail: { label: 'Petpooja Retail', cls: 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300' },
  zoho: { label: 'Zoho CRM', cls: 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300' },
  greythr: { label: 'greytHR', cls: 'border-green-300 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300' },
  tally: { label: 'Tally', cls: 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300' },
  tm: { label: 'Thought Metrics', cls: 'border-teal-300 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300' },
  gbp: { label: 'Google Business', cls: 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300' },
} as const;
export type SourceKey = keyof typeof SOURCES;

export const PALETTE = ['#6ea8fe', '#a78bfa', '#f97316', '#facc15', '#3ecf8e', '#f43f5e', '#22d3ee', '#fb923c', '#c4b5fd', '#64748b'];
export const BLUE_GRAD = 'linear-gradient(180deg,#8fbcff,#3d7cf0)';

export function SourceTag({ s }: { s: SourceKey }) {
  return <span className={`inline-block whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${SOURCES[s].cls}`}>{SOURCES[s].label}</span>;
}

export function Card({ title, sources, right, children, className = '' }: { title?: React.ReactNode; sources?: SourceKey[]; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const head =
    title || right ? (
      <>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {title && <h2 className="text-[19px] font-normal leading-tight">{title}</h2>}
          {sources?.map((s) => (
            <SourceTag key={s} s={s} />
          ))}
        </div>
        {right}
      </>
    ) : null;
  return (
    <CardShell head={head} className={className} label={typeof title === 'string' ? title : 'this card'}>
      {children}
    </CardShell>
  );
}

/** Round icon button / link used in card corners. */
export function RoundLink({ href, children, title }: { href: string; children: React.ReactNode; title?: string }) {
  return (
    <Link href={href} title={title} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-background text-muted hover:text-foreground">
      {children}
    </Link>
  );
}
export const ArrowUpRight = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export function Pill({ value, invert = false, points = false }: { value: number | null; invert?: boolean; points?: boolean }) {
  if (value == null || !Number.isFinite(value)) return null;
  const good = invert ? value < 0 : value >= 0;
  const txt = points ? `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} pts` : `${Math.abs(value * 100).toFixed(1)}%`;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ${good ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'}`}>
      {!points && (value >= 0 ? '▲' : '▼')} {txt}
    </span>
  );
}

export function Delta({ value, suffix = 'vs previous period', invert = false, points = false }: { value: number | null; suffix?: string; invert?: boolean; points?: boolean }) {
  if (value == null || !Number.isFinite(value)) return <span className="text-xs text-muted">no earlier data to compare</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <Pill value={value} invert={invert} points={points} />
      {suffix && <span className="text-muted">{suffix}</span>}
    </span>
  );
}

export function Kpi({ title, value, sub, sources, live, children, href }: { title: string; value: string; sub?: React.ReactNode; sources?: SourceKey[]; live?: boolean; children?: React.ReactNode; href?: string }) {
  const body = (
    <section className="surface flex h-full flex-col overflow-hidden rounded-[26px] border border-line px-5 pb-4 pt-5 transition hover:border-accent/50">
      <div className="flex items-center justify-between gap-2 text-sm text-muted">
        {title}
        {live && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
            <i className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            LIVE
          </span>
        )}
      </div>
      <div className="mt-2 text-[30px] font-light leading-none tracking-tight tabular-nums">{value}</div>
      <div className="mt-2 min-h-5">{sub}</div>
      {sources && (
        <div className="mt-2 flex flex-wrap gap-1">
          {sources.map((s) => (
            <SourceTag key={s} s={s} />
          ))}
        </div>
      )}
      <div className="mt-auto pt-3">{children}</div>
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
export function Area({ values, color = '#6ea8fe', height = 64, id }: { values: number[]; color?: string; height?: number; id: string }) {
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

/** Small hatched bars (sparkline style); the last bar is highlighted. */
export function MiniBars({ values, color, height = 64, highlightLast = true }: { values: number[]; color?: string; height?: number; highlightLast?: boolean }) {
  const max = Math.max(1, ...values);
  if (!values.length) return <div style={{ height }} />;
  return (
    <div className="flex items-end gap-1" style={{ height }}>
      {values.map((v, i) => {
        const hi = highlightLast && i === values.length - 1;
        return <div key={i} className={`flex-1 rounded-md ${hi ? '' : 'hatch border border-line'}`} style={{ height: `${Math.max(6, (v / max) * 100)}%`, background: hi ? (color ?? BLUE_GRAD) : undefined }} />;
      })}
    </div>
  );
}

/** Compact axis label: ₹1,60,220 -> ₹1.6 L. */
const fmtAxis = (v: number, format: (v: number) => string) => {
  const f = format(v);
  if (!f.startsWith('₹') || /[KLC]/.test(f)) return f.replace(/\.0(?= )/, '');
  const a = Math.abs(v);
  return a >= 1e5 ? `₹${(v / 1e5).toFixed(1).replace(/\.0$/, '')} L` : a >= 1e3 ? `₹${(v / 1e3).toFixed(1).replace(/\.0$/, '')} K` : f;
};

/** Hatched vertical bar chart. The highest bar is highlighted in blue with its value. */
export function BarChart({ data, format, color, height = 200, highlight = 'max' }: { data: { label: string; value: number; title?: string; part?: number }[]; format: (v: number) => string; color?: string; height?: number; highlight?: 'max' | 'last' | 'none' }) {
  if (!data.length) return <Empty />;
  const max = Math.max(1, ...data.map((d) => d.value));
  const hiIdx = highlight === 'none' ? -1 : highlight === 'last' ? data.length - 1 : data.findIndex((d) => d.value === max);
  const every = Math.ceil(data.length / 14);
  const gap = data.length > 20 ? 'gap-[3px]' : 'gap-2';
  const yTicks = [1, 0.75, 0.5, 0.25, 0];
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
      <div className="pt-7" aria-hidden>
        <div className="relative text-right text-[11px] text-muted tabular-nums" style={{ height }}>
          {yTicks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(1 - t) * 100}%` }}>
              {t ? fmtAxis(max * t, format) : '0'}
            </span>
          ))}
          <span className="invisible block">{fmtAxis(max, format)}</span>
        </div>
      </div>
      <div>
        <div className={`flex items-end ${gap} pt-7`} style={{ height: height + 28, boxSizing: 'border-box' }}>
          {data.map((d, i) => {
            const hi = i === hiIdx && d.value > 0;
            const h = Math.max(2, (d.value / max) * 100);
            return (
              <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.title ?? d.label}: ${format(d.value)}`}>
                <div
                  className={`relative w-full overflow-hidden ${data.length > 20 ? 'rounded-md' : 'rounded-xl'} ${hi ? '' : 'hatch border border-line'} transition group-hover:brightness-125`}
                  style={{ height: `${h}%`, background: hi ? (color ?? BLUE_GRAD) : undefined }}
                >
                  {!hi && data.length <= 20 && h > 8 && <i className="absolute left-1/2 top-[7px] h-[3px] w-[40%] -translate-x-1/2 rounded bg-foreground/70" />}
                  {d.part != null && d.value > 0 && (
                    <div className={`absolute inset-x-0 bottom-0 ${hi ? 'border-t border-dashed border-white/60 bg-[#2552ad]/70' : 'border-t border-dashed border-orange-500/60 bg-orange-500/25'}`} style={{ height: `${(d.part / d.value) * 100}%` }} />
                  )}
                  {hi && data.length <= 10 && <span className="absolute inset-x-0 bottom-2 text-center text-[10.5px] font-semibold text-white">{format(d.value)}</span>}
                </div>
                {hi && (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#cfe1ff] px-1.5 py-0.5 text-[10px] font-bold text-[#163a7a]" style={{ bottom: `calc(${h}% + 4px)` }}>
                    {data.length > 10 ? fmtAxis(d.value, format) : 'best'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className={`mt-2 flex ${gap} text-[11px] text-muted`}>
          {data.map((d, i) => (
            <div key={i} className={`min-w-0 flex-1 truncate text-center ${i === hiIdx ? 'text-foreground' : ''}`}>
              {i % every === 0 || i === data.length - 1 ? d.label : ''}
            </div>
          ))}
        </div>
      </div>
      <div className="col-span-2">
        <BarDetail data={data} format={format} />
      </div>
    </div>
  );
}

function BarDetail({ data, format }: { data: { label: string; value: number; title?: string; part?: number }[]; format: (v: number) => string }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const avg = data.length ? total / data.length : 0;
  const hasTitle = data.some((d) => d.title && d.title !== d.label);
  return (
    <DetailTable
      columns={[{ label: 'Item' }, { label: 'Value', num: true }, { label: 'Share', num: true }, { label: 'vs average', num: true }, ...(hasTitle ? [{ label: 'Breakdown' }] : [])]}
      rows={data.map((d) => [d.label, format(d.value), share(d.value, total), avg ? `${d.value >= avg ? '+' : '−'}${Math.abs(((d.value - avg) / avg) * 100).toFixed(0)}%` : '–', ...(hasTitle ? [<span key="t" className="text-muted">{d.title}</span>] : [])])}
      total={['Total', format(total), '100%', `avg ${format(avg)}`, ...(hasTitle ? [''] : [])]}
    />
  );
}

/** Horizontal bars with label and value, on a hatched track. */
export function HBars({ rows, format, color = 'linear-gradient(90deg,#6ea8fe,#a78bfa)', limit = 8, sub }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string; color?: string; limit?: number; sub?: boolean }) {
  const list = rows.slice(0, limit);
  if (!list.length) return <Empty />;
  const max = Math.max(1, ...list.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {list.map((r) => (
        <li key={r.label} className="text-[13px] conly">
          <div className="flex justify-between gap-3">
            <span className="truncate">
              {r.label}
              {sub && r.sub && <span className="ml-1.5 text-xs text-muted">{r.sub}</span>}
            </span>
            <span className="tabular-nums text-muted">{format(r.value)}</span>
          </div>
          <div className="hatch mt-1.5 h-2 overflow-hidden rounded-full">
            <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
      <li className="list-none">
        <DetailTable
          columns={[{ label: 'Item' }, ...(rows.some((r) => r.sub) ? [{ label: 'Note' }] : []), { label: 'Value', num: true }, { label: 'Share', num: true }]}
          rows={rows.map((r) => [r.label, ...(rows.some((x) => x.sub) ? [<span key="s" className="text-muted">{r.sub ?? ''}</span>] : []), format(r.value), share(r.value, rows.reduce((a, x) => a + x.value, 0))])}
          total={['Total', ...(rows.some((r) => r.sub) ? [''] : []), format(rows.reduce((a, x) => a + x.value, 0)), '100%']}
          note={rows.length > limit ? `All ${rows.length} rows (the card shows the top ${limit}).` : undefined}
        />
      </li>
    </ul>
  );
}

/** Donut with legend. Items with `pending` show in the legend without a slice. */
export function Donut({ items, center, centerSub, format }: { items: { label: string; value: number; pending?: string }[]; center: string; centerSub: string; format: (v: number) => string }) {
  const real = items.filter((i) => !i.pending && i.value > 0);
  const total = real.reduce((a, b) => a + b.value, 0);
  const r = 74;
  const c = 2 * Math.PI * r;
  const gap = real.length > 1 ? 16 : 0;
  let offset = 0;
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[190px_1fr]">
      <svg viewBox="0 0 200 200" className="mx-auto w-48">
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--subtle)" strokeWidth="22" />
        <g transform="rotate(-90 100 100)">
          {real.map((it, i) => {
            const len = total ? (it.value / total) * c : 0;
            const el = <circle key={it.label} cx="100" cy="100" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="22" strokeLinecap={gap ? 'round' : 'butt'} strokeDasharray={`${Math.max(0.1, len - gap)} ${c}`} strokeDashoffset={-(offset + gap / 2)} />;
            offset += len;
            return el;
          })}
        </g>
        <text x="100" y="99" textAnchor="middle" className="fill-foreground" fontSize="24" fontWeight="300">
          {center}
        </text>
        <text x="100" y="120" textAnchor="middle" className="fill-muted" fontSize="11.5">
          {centerSub}
        </text>
      </svg>
      <ul className="space-y-2.5 text-[13px]">
        {items.map((it) => {
          const idx = real.indexOf(it);
          return (
            <li key={it.label} className="grid grid-cols-[10px_1fr_auto] items-start gap-2.5">
              <i className="mt-1.5 h-2 w-2 rounded-full" style={{ background: it.pending ? 'var(--line)' : PALETTE[idx % PALETTE.length] }} />
              <div className="min-w-0">
                <div className="truncate">{it.label}</div>
                <div className="text-xs text-muted tabular-nums">{it.pending ?? format(it.value)}</div>
              </div>
              <span className="text-xs text-muted tabular-nums">{!it.pending && total ? `${((it.value / total) * 100).toFixed(1)}%` : 'soon'}</span>
            </li>
          );
        })}
      </ul>
      <div className="sm:col-span-2">
        <DetailTable
          columns={[{ label: 'Item' }, { label: 'Value', num: true }, { label: 'Share', num: true }]}
          rows={[...items].sort((a, b) => b.value - a.value).map((it) => [it.label, it.pending ?? format(it.value), it.pending ? 'soon' : share(it.value, total)])}
          total={['Total', format(total), '100%']}
        />
      </div>
    </div>
  );
}

const FUNNEL_COLORS = ['linear-gradient(90deg,#8fbcff,#3d7cf0)', 'linear-gradient(90deg,#c4b5fd,#7c5cf0)', 'linear-gradient(90deg,#fde68a,#eab308)', 'linear-gradient(90deg,#86efac,#22c55e)', 'linear-gradient(90deg,#fdba74,#f97316)'];
/** Funnel: horizontal bars with counts and step-to-step conversion. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <div className="space-y-2.5">
      {steps.map((s, i) => (
        <div key={s.label} className="grid grid-cols-[104px_1fr_54px] items-center gap-3 text-[13px]">
          <span className="truncate text-muted">{s.label}</span>
          <div className="hatch h-7 overflow-hidden rounded-[10px]">
            <div className="flex h-full min-w-9 items-center rounded-[10px] px-2.5 text-xs font-semibold text-[#0b1630] tabular-nums" style={{ width: `${Math.max(2, (s.value / first) * 100)}%`, background: FUNNEL_COLORS[i % FUNNEL_COLORS.length] }}>
              {s.value.toLocaleString('en-IN')}
            </div>
          </div>
          <span className="text-right text-xs text-muted tabular-nums">{i === 0 ? '100%' : `${steps[i - 1].value ? ((s.value / steps[i - 1].value) * 100).toFixed(1) : '0'}%`}</span>
        </div>
      ))}
      <DetailTable
        columns={[{ label: 'Step' }, { label: 'Count', num: true }, { label: 'From step before', num: true }, { label: 'Dropped', num: true }, { label: 'From first step', num: true }]}
        rows={steps.map((s, i) => [s.label, s.value.toLocaleString('en-IN'), i === 0 ? '100%' : share(s.value, steps[i - 1].value), i === 0 ? '–' : Math.max(0, steps[i - 1].value - s.value).toLocaleString('en-IN'), share(s.value, steps[0]?.value ?? 0)])}
      />
    </div>
  );
}

export function Meter({ value, color = '#3ecf8e' }: { value: number; color?: string }) {
  return (
    <div className="hatch h-2 w-full overflow-hidden rounded-full">
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, background: color }} />
    </div>
  );
}

/** Tick meter (like a payment-score bar): `filled` of `total` ticks lit. */
export function Ticks({ filled, total, count = 40, color = '#facc15' }: { filled: number; total: number; count?: number; color?: string }) {
  const lit = total ? Math.round((filled / total) * count) : 0;
  return (
    <div className="flex h-5 flex-1 items-stretch gap-[2px]">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className="flex-1 rounded-[1px]" style={{ background: i < lit ? color : 'var(--line)' }} />
      ))}
    </div>
  );
}

/** Small inner tile: label + big number + optional chip. */
export function Tile({ label, value, chip, chipCls = 'bg-emerald-500 text-[#03230f]', valueCls = '' }: { label: string; value: string; chip?: string; chipCls?: string; valueCls?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-subtle px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className={`text-[26px] font-light leading-none tabular-nums ${valueCls}`}>{value}</span>
        {chip && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${chipCls}`}>{chip}</span>}
      </div>
    </div>
  );
}

export function Empty({ text = 'No data for this period' }: { text?: string }) {
  return <p className="py-6 text-center text-sm text-muted">{text}</p>;
}

/** Placeholder for a source that is not connected yet. */
export function Awaiting({ title, source, reason, params }: { title: string; source: SourceKey; reason: string; params: string[] }) {
  return (
    <Card
      title={title}
      sources={[source]}
      right={
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px]">
          <i className="h-1.5 w-1.5 rounded-full bg-orange-500" />
          Awaiting access
        </span>
      }
    >
      <p className="text-[13px] text-muted">{reason}</p>
      <ul className="mt-3 space-y-1.5 text-xs text-muted">
        {params.map((p) => (
          <li key={p} className="flex gap-2">
            <span className="text-foreground/40">—</span>
            {p}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Range selector rendered as a pill segment of links (keeps other query params). */
export function RangeTabs({ ranges, current, base, extra = {} }: { ranges: readonly { key: string; label: string }[]; current: string; base: string; extra?: Record<string, string | undefined> }) {
  return (
    <div className="no-scrollbar flex max-w-full overflow-x-auto rounded-full border border-line bg-background p-1 text-[12.5px]">
      {ranges.map((r) => {
        const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)), range: r.key } as Record<string, string>);
        return (
          <Link key={r.key} href={`${base}?${q}`} className={`whitespace-nowrap rounded-full px-3.5 py-1.5 ${r.key === current ? 'bg-foreground font-semibold text-background' : 'text-muted hover:text-foreground'}`}>
            {r.label}
          </Link>
        );
      })}
    </div>
  );
}

/** Month calendar. Days inside [from, to] are shaded, `today` is highlighted, days after today are hatched. */
export function Calendar({ month, from, to, today, hrefFor }: { month: string; from: string; to: string; today: string; hrefFor?: (d: string) => string }) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return (
    <div>
      <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-xs text-muted">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="hatch h-9 rounded-[10px] border border-line" />;
          const isToday = d === today;
          const inRange = d >= from && d <= to;
          const future = d > today;
          const cls = isToday
            ? 'bg-[linear-gradient(180deg,#8fbcff,#3d7cf0)] font-bold text-[#06142e]'
            : inRange
              ? 'border border-accent/40 bg-accent/15'
              : future
                ? 'border border-line text-muted/60'
                : 'border border-line bg-subtle';
          const inner = (
            <div className={`relative grid h-9 place-items-center rounded-[10px] text-[13px] tabular-nums ${cls}`}>
              {Number(d.slice(8))}
              {isToday && <i className="absolute bottom-1 h-1 w-1 rounded-full bg-[#06142e]" />}
            </div>
          );
          return hrefFor && !future ? (
            <Link key={i} href={hrefFor(d)} className="hover:brightness-125">
              {inner}
            </Link>
          ) : (
            <div key={i}>{inner}</div>
          );
        })}
      </div>
    </div>
  );
}
