/** Compact rupees: ₹4.20 Cr, ₹38.6 L, ₹12.4 K, ₹950. */
export function inr(v: number) {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`;
  if (a >= 1e3) return `₹${(v / 1e3).toFixed(1)} K`;
  return `₹${Math.round(v)}`;
}
/** Change as a fraction, or null when there is nothing to compare with. */
export const change = (cur: number, prev: number) => (prev > 0 ? (cur - prev) / prev : null);
export const pctText = (v: number | null) => (v == null ? 'no earlier data' : `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(0)}%`);
