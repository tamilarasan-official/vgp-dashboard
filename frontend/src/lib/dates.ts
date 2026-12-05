/** IST date helpers shared by pages (dates are YYYY-MM-DD strings). */
export function istToday() {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}
export function addDays(d: string, n: number) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
export const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: '7 days' },
  { key: 'month', label: 'This month' },
  { key: 'lastmonth', label: 'Last month' },
  { key: '30d', label: '30 days' },
] as const;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Resolve a range key (or an explicit from/to, e.g. a day picked on the calendar) to from/to dates (IST). */
export function resolveRange(key: string | undefined, cFrom?: string, cTo?: string): { key: string; from: string; to: string; label: string } {
  const t = istToday();
  if (key === 'custom' && cFrom && cTo && ISO.test(cFrom) && ISO.test(cTo) && cFrom <= cTo && cTo <= t && cFrom >= addDays(t, -400)) {
    return { key: 'custom', from: cFrom, to: cTo, label: cFrom === cTo ? fmtDay(cFrom) : `${fmtDay(cFrom)} – ${fmtDay(cTo)}` };
  }
  const monthStart = `${t.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const map: Record<string, [string, string]> = {
    today: [t, t],
    yesterday: [addDays(t, -1), addDays(t, -1)],
    '7d': [addDays(t, -6), t],
    month: [monthStart, t],
    lastmonth: [`${lastMonthEnd.slice(0, 8)}01`, lastMonthEnd],
    '30d': [addDays(t, -29), t],
  };
  const k = key && key in map ? key : 'month';
  const [from, to] = map[k];
  return { key: k, from, to, label: RANGES.find((r) => r.key === k)!.label };
}
