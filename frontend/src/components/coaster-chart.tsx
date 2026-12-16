'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** One day on the chart. `prev` is the same position in the previous period (for the dashed track). */
export type CoasterDay = {
  date: string; // YYYY-MM-DD
  label: string; // axis label
  value: number;
  prev: number | null;
  prevDate?: string;
  running?: boolean; // today, not finished yet
  parts: { label: string; value: number }[];
};

const W = 1000;
const P = { l: 56, r: 18, t: 58, b: 30 };

/** Same as fmtINRShort in lib/api (that file is server-only, and functions cannot be passed in from a server page). */
const format = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`;
  if (a >= 1e3) return `₹${(v / 1e3).toFixed(1)} K`;
  return `₹${Math.round(v)}`;
};
const inr = (v: number) => '₹' + Math.round(v).toLocaleString('en-IN');
const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Monotone cubic path: smooth, but never overshoots below zero or above a peak. */
function smooth(pts: [number, number][]) {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [];
  const m: number[] = [];
  const t: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

function niceStep(max: number) {
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  return ([1, 2, 2.5, 3, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p) || 1;
}

/**
 * Revenue as a roller-coaster ride: the track height is each day's revenue, a car rides to the
 * day under the pointer, the previous period is a faint dashed track. Reads exactly like a line chart.
 */
export function CoasterChart({ data, prevLabel, height = 280 }: { data: CoasterDay[]; prevLabel: string; height?: number }) {
  const H = height;
  const n = data.length;
  const trackPath = useRef<SVGPathElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [car, setCar] = useState<{ x: number; y: number; a: number } | null>(null);
  const [hover, setHover] = useState<{ i: number; left: number; top: number } | null>(null);
  const anim = useRef(0);
  const pos = useRef(0);

  // finished days form the track; today (still running) is shown as a separate marker
  const done = data.filter((d) => !d.running);
  const run = data.find((d) => d.running);

  const g = useMemo(() => {
    const max0 = Math.max(1, ...data.map((d) => d.value), ...data.map((d) => d.prev ?? 0));
    const step = niceStep(max0);
    const max = Math.ceil(max0 / step) * step;
    const pw = W - P.l - P.r;
    const ph = H - P.t - P.b;
    const pad = n > 1 ? 14 : 0;
    const x = (i: number) => (n > 1 ? P.l + pad + ((pw - 2 * pad) * i) / (n - 1) : P.l + pw / 2);
    const y = (v: number) => P.t + ph * (1 - v / max);
    const pts = data.map((d, i) => [x(i), y(d.value)] as [number, number]);
    const trackPts = pts.filter((_, i) => !data[i].running);
    const prevPts = data.map((d, i) => (d.prev == null ? null : ([x(i), y(d.prev)] as [number, number]))).filter((p): p is [number, number] => !!p);
    const ticks: number[] = [];
    for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v);
    const every = Math.max(1, Math.ceil(n / 8));
    return { max, pw, ph, x, y, pts, trackPts, prevPts, ticks, every, track: smooth(trackPts), prevTrack: smooth(prevPts) };
  }, [data, H, n]);

  const peak = done.length ? data.indexOf(done.reduce((a, b) => (b.value > a.value ? b : a))) : -1;

  const placeAt = useCallback((len: number) => {
    const p = trackPath.current;
    if (!p) return;
    const total = p.getTotalLength();
    const a = p.getPointAtLength(Math.max(0, len - 1));
    const b = p.getPointAtLength(Math.min(total, len + 1));
    const c = p.getPointAtLength(len);
    setCar({ x: c.x, y: c.y, a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI });
  }, []);

  const rideTo = useCallback(
    (target: number, ms: number) => {
      cancelAnimationFrame(anim.current);
      const from = pos.current;
      const t0 = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        pos.current = from + (target - from) * e;
        placeAt(pos.current);
        if (k < 1) anim.current = requestAnimationFrame(tick);
      };
      anim.current = requestAnimationFrame(tick);
    },
    [placeAt],
  );

  const totalLen = () => trackPath.current?.getTotalLength() ?? 0;
  const lenAtX = (tx: number) => {
    const p = trackPath.current;
    if (!p) return 0;
    let lo = 0;
    let hi = p.getTotalLength();
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2;
      if (p.getPointAtLength(mid).x < tx) lo = mid;
      else hi = mid;
    }
    return lo;
  };

  const ride = useCallback(() => {
    const end = trackPath.current?.getTotalLength() ?? 0;
    pos.current = 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pos.current = end;
      placeAt(end);
    } else rideTo(end, Math.min(3200, 900 + n * 110));
  }, [n, placeAt, rideTo]);

  useEffect(() => {
    if (g.trackPts.length < 2) {
      setCar(null);
      return;
    }
    ride();
    return () => cancelAnimationFrame(anim.current);
  }, [g.track, g.trackPts.length, ride]);

  if (!n) return <div className="grid h-40 place-items-center text-sm text-muted">No data for this period</div>;

  const onMove = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) * W) / r.width;
    const i = n > 1 ? Math.max(0, Math.min(n - 1, Math.round(((vx - P.l - 14) / (g.pw - 28)) * (n - 1)))) : 0;
    setHover({ i, left: clientX - r.left, top: clientY - r.top });
    if (!data[i].running && g.trackPts.length > 1) rideTo(lenAtX(g.x(i)), 350);
  };
  const onLeave = () => {
    setHover(null);
    if (g.trackPts.length > 1) rideTo(totalLen(), 500);
  };

  const dense = n > 62; // long custom ranges: skip pillars and ties
  const h = hover ? data[hover.i] : null;
  const ch = h && h.prev ? ((h.value - h.prev) / h.prev) * 100 : null;
  const lastTrack = g.trackPts[g.trackPts.length - 1];

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <svg width="24" height="8" aria-hidden>
            <line x1="1" y1="4" x2="23" y2="4" stroke="var(--coaster-track)" strokeWidth="5" />
            <line x1="1" y1="4" x2="23" y2="4" stroke="var(--card)" strokeWidth="1.4" />
          </svg>
          This period
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="24" height="8" aria-hidden>
            <line x1="1" y1="4" x2="23" y2="4" stroke="var(--coaster-ghost)" strokeWidth="2" strokeDasharray="4 4" />
          </svg>
          {prevLabel}
        </span>
        {g.trackPts.length > 1 && (
          <button type="button" onClick={ride} className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[11.5px] text-muted hover:text-foreground">
            ▶ Ride again
          </button>
        )}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Daily revenue as a coaster track. ${data.map((d) => `${d.label}: ${format(d.value)}`).join(', ')}`}
        onMouseMove={(e) => onMove(e.clientX, e.clientY)}
        onMouseLeave={onLeave}
        onTouchStart={(e) => onMove(e.touches[0].clientX, e.touches[0].clientY)}
      >
        <defs>
          <linearGradient id="coaster-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--coaster-sky)" />
            <stop offset="1" stopColor="var(--card)" />
          </linearGradient>
        </defs>
        <rect x={P.l} y={0} width={g.pw} height={H - P.b} rx={14} fill="url(#coaster-sky)" />
        {[[120, 26], [260, 14], [410, 36], [560, 18], [700, 30], [880, 12], [950, 40], [330, 52], [640, 50]].map(([sx, sy]) => (
          <circle key={`${sx}`} cx={sx} cy={sy} r={1.2} fill="var(--coaster-star)" opacity={0.7} />
        ))}

        {g.ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={g.y(v)} y2={g.y(v)} stroke="var(--line)" strokeOpacity={v ? 0.6 : 1} />
            <text x={P.l - 10} y={g.y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
              {v ? format(v) : '0'}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          i % g.every === 0 || i === n - 1 ? (
            <text key={d.date} x={g.x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">
              {d.label}
            </text>
          ) : null,
        )}

        {g.prevPts.length > 1 && <path d={g.prevTrack} fill="none" stroke="var(--coaster-ghost)" strokeWidth={2} strokeDasharray="5 5" opacity={0.85} />}

        {/* support pillars with cross bracing */}
        {!dense &&
          g.trackPts.map(([px, py], i) => {
            const next = g.trackPts[i + 1];
            const low = H - P.b;
            const top = next ? Math.max(py, next[1]) + 6 : 0;
            return (
              <g key={`s${i}`} stroke="var(--coaster-support)">
                <line x1={px} x2={px} y1={py + 4} y2={low} strokeWidth={2} />
                {next && low - top > 24 && (
                  <>
                    <line x1={px} y1={low} x2={next[0]} y2={top} strokeWidth={1} />
                    <line x1={px} y1={top} x2={next[0]} y2={low} strokeWidth={1} />
                  </>
                )}
              </g>
            );
          })}

        {/* the track: ties, then twin rails */}
        {g.trackPts.length > 1 && (
          <>
            {!dense && <path d={g.track} fill="none" stroke="var(--coaster-tie)" strokeWidth={11} strokeDasharray="2 7" opacity={0.9} />}
            <path d={g.track} fill="none" stroke="var(--coaster-track)" strokeWidth={6} strokeLinecap="round" />
            <path d={g.track} fill="none" stroke="var(--card)" strokeWidth={1.6} strokeLinecap="round" />
            <path ref={trackPath} d={g.track} fill="none" stroke="none" />
          </>
        )}
        {g.trackPts.length === 1 && <circle cx={g.trackPts[0][0]} cy={g.trackPts[0][1]} r={5} fill="var(--coaster-track)" />}

        {/* today, still running: dotted lead-in to a hollow marker */}
        {run && (() => {
          const i = data.indexOf(run);
          const [tx, ty] = g.pts[i];
          return (
            <g>
              {lastTrack && <line x1={lastTrack[0]} y1={lastTrack[1]} x2={tx} y2={ty} stroke="var(--coaster-track)" strokeWidth={2} strokeDasharray="2 4" />}
              <circle cx={tx} cy={ty} r={5} fill="var(--card)" stroke="var(--coaster-track)" strokeWidth={2.5} />
              <text x={tx - 4} y={ty - 16} textAnchor="end" fontSize={11} fill="var(--muted)" stroke="var(--card)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
                today so far · {format(run.value)}
              </text>
            </g>
          );
        })()}

        {/* best day flag */}
        {peak >= 0 && done.length > 1 && (() => {
          const [fx, fy] = g.pts[peak];
          const right = fx < W - 260;
          return (
            <g>
              <line x1={fx} x2={fx} y1={fy - 6} y2={fy - 36} stroke="var(--muted)" strokeWidth={1.5} />
              <path d={`M${fx},${fy - 36} l${right ? 20 : -20},6 l${right ? -20 : 20},6 Z`} fill="var(--coaster-flag)" />
              <text x={fx + (right ? 26 : -26)} y={fy - 27} textAnchor={right ? 'start' : 'end'} fontSize={12} fontWeight={600} fill="var(--foreground)">
                Best day · {format(data[peak].value)}
              </text>
              <text x={fx + (right ? 26 : -26)} y={fy - 13} textAnchor={right ? 'start' : 'end'} fontSize={11} fill="var(--muted)">
                {dayName(data[peak].date)}
              </text>
            </g>
          );
        })()}

        {/* the car */}
        {car && (
          <g transform={`translate(${car.x},${car.y}) rotate(${car.a})`} aria-hidden>
            <rect x={-15} y={-15} width={30} height={11} rx={4} fill="var(--coaster-car)" />
            <rect x={-10} y={-19} width={8} height={5} rx={2} fill="var(--coaster-seat)" />
            <rect x={2} y={-19} width={8} height={5} rx={2} fill="var(--coaster-seat)" />
            <circle cx={-9} cy={-3} r={3} fill="var(--foreground)" />
            <circle cx={9} cy={-3} r={3} fill="var(--foreground)" />
          </g>
        )}

        {hover && <line x1={g.x(hover.i)} x2={g.x(hover.i)} y1={P.t - 14} y2={H - P.b} stroke="var(--muted)" strokeDasharray="2 4" />}
        <rect x={P.l} y={0} width={g.pw} height={H - P.b} fill="transparent" style={{ cursor: 'pointer' }} />
      </svg>

      {/* full table, shown when the card is expanded */}
      <div className="xonly mt-6 border-t border-line pt-5">
        <h3 className="mb-2 text-[13px] font-medium text-muted">Day by day</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px] tabular-nums">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-muted">
                <th className="border-b border-line pb-2 pr-4 text-left font-medium">Day</th>
                {data[0]?.parts.map((p) => (
                  <th key={p.label} className="border-b border-line pb-2 pr-4 text-right font-medium">
                    {p.label}
                  </th>
                ))}
                <th className="border-b border-line pb-2 pr-4 text-right font-medium">Total</th>
                <th className="border-b border-line pb-2 pr-4 text-right font-medium">{prevLabel}</th>
                <th className="border-b border-line pb-2 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => {
                const c = d.prev ? ((d.value - d.prev) / d.prev) * 100 : null;
                return (
                  <tr key={d.date} className={`border-b border-line/60 hover:bg-subtle/60 ${[0, 6].includes(new Date(`${d.date}T00:00:00Z`).getUTCDay()) ? 'bg-subtle/40' : ''}`}>
                    <td className="py-2 pr-4">
                      {dayName(d.date)}
                      {d.running ? <span className="text-muted"> · so far</span> : ''}
                    </td>
                    {d.parts.map((p) => (
                      <td key={p.label} className="py-2 pr-4 text-right">
                        {inr(p.value)}
                      </td>
                    ))}
                    <td className="py-2 pr-4 text-right font-medium">{inr(d.value)}</td>
                    <td className="py-2 pr-4 text-right text-muted">
                      {d.prev == null ? '–' : inr(d.prev)}
                      {d.prevDate ? <span className="ml-1 text-[11px]">({dayName(d.prevDate)})</span> : null}
                    </td>
                    <td className={`py-2 text-right ${c == null || d.running ? 'text-muted' : c >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>{c == null || d.running ? '–' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c).toFixed(0)}%`}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-2.5 pr-4">Total</td>
                {data[0]?.parts.map((p, j) => (
                  <td key={p.label} className="pt-2.5 pr-4 text-right">
                    {inr(data.reduce((a, d) => a + (d.parts[j]?.value ?? 0), 0))}
                  </td>
                ))}
                <td className="pt-2.5 pr-4 text-right">{inr(data.reduce((a, d) => a + d.value, 0))}</td>
                <td className="pt-2.5 pr-4 text-right text-muted">{inr(data.reduce((a, d) => a + (d.prev ?? 0), 0))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-[11.5px] text-muted">Weekends are shaded.</p>
      </div>

      {hover && h && (
        <div
          className="pointer-events-none absolute z-10 min-w-[210px] rounded-xl border border-line bg-card px-3 py-2.5 text-[12px] shadow-xl"
          style={{ left: hover.left > (svgRef.current?.clientWidth ?? 0) - 240 ? hover.left - 230 : hover.left + 16, top: Math.max(0, hover.top - 40) }}
        >
          <div className="mb-1 font-semibold text-foreground">
            {dayName(h.date)}
            {h.running ? ' · so far' : ''}
          </div>
          {h.parts.map((p) => (
            <div key={p.label} className="flex justify-between gap-4 leading-6 text-muted">
              <span>{p.label}</span>
              <b className="font-medium tabular-nums text-foreground">{inr(p.value)}</b>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-4 border-t border-line pt-1 leading-6 text-muted">
            <span>Total</span>
            <b className="font-semibold tabular-nums text-foreground">{inr(h.value)}</b>
          </div>
          {h.prev != null && (
            <div className="flex justify-between gap-4 leading-6 text-muted">
              <span>{h.prevDate ? dayName(h.prevDate) : prevLabel}</span>
              <b className="font-medium tabular-nums text-foreground">{inr(h.prev)}</b>
            </div>
          )}
          {ch != null && !h.running && (
            <div className="flex justify-between gap-4 leading-6 text-muted">
              <span>Change</span>
              <b className={`font-semibold tabular-nums ${ch >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {ch >= 0 ? '▲' : '▼'} {Math.abs(ch).toFixed(0)}%
              </b>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
