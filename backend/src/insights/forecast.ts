/* Simple, explainable sales forecast: recent level × usual pattern of the weekday.
   It does not know about holidays, weather, events or price changes. */
import { addDays, weekday } from '../common/ist-date';

export type Point = { date: string; value: number };
export const MIN_DAYS = 21;
const HISTORY = 56; // look at most 8 weeks back
const LEVEL_DAYS = 14;

/** Forecast the `count` days after the last point of `series` (one point per day, no gaps). */
export function predict(series: Point[], count: number): Point[] {
  const s = series.slice(-HISTORY);
  if (!s.length) return [];
  const mean = s.reduce((a, p) => a + p.value, 0) / s.length;
  const factor = Array.from({ length: 7 }, (_, wd) => {
    const v = s.filter((p) => weekday(p.date) === wd).map((p) => p.value);
    if (!v.length || !mean) return 1;
    const f = v.reduce((a, b) => a + b, 0) / v.length / mean;
    return (f * v.length + 1) / (v.length + 1); // few weeks of data: lean towards "a normal day"
  });
  const recent = s.slice(-LEVEL_DAYS);
  const weight = recent.reduce((a, p) => a + factor[weekday(p.date)], 0);
  const level = weight ? recent.reduce((a, p) => a + p.value, 0) / weight : 0;
  const last = s[s.length - 1].date;
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(last, i + 1);
    return { date, value: Math.max(0, level * factor[weekday(date)]) };
  });
}

/** How wrong the method was when asked to predict the last 14 days it had not seen. null = not enough history. */
export function backtest(series: Point[]): { total: number; daily: number } | null {
  const test = series.slice(-14);
  const train = series.slice(0, -14);
  if (test.length < 14 || train.length < MIN_DAYS) return null;
  const p = predict(train, 14);
  const actual = test.reduce((a, x) => a + x.value, 0);
  if (!actual) return null;
  const guess = p.reduce((a, x) => a + x.value, 0);
  return {
    total: Math.abs(guess - actual) / actual,
    daily: test.reduce((a, x, i) => a + Math.abs(x.value - p[i].value), 0) / actual,
  };
}
