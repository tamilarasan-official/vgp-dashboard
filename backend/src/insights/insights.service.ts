import { BadRequestException, Injectable } from '@nestjs/common';
import { addDays, dateRange, istToday, monthEnd } from '../common/ist-date';
import { PrismaService } from '../prisma/prisma.service';
import { backtest, MIN_DAYS, predict } from './forecast';
import { LINES, RevenueService } from './revenue.service';

/** Forecast and targets vs actual. */
@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly revenue: RevenueService,
  ) {}

  async outlook(month = istToday().slice(0, 7)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const today = istToday();
    const yesterday = addDays(today, -1);
    const start = `${month}-01`;
    const end = monthEnd(month);
    const current = today.slice(0, 7) === month;
    const [targets, coverage, history, monthRows] = await Promise.all([
      this.prisma.monthlyTarget.findMany({ where: { month } }),
      this.revenue.coverage(),
      this.revenue.daily(addDays(yesterday, -69), yesterday), // full days only: today is still running
      this.revenue.daily(start, end),
    ]);
    const daysToEnd = current ? dateRange(today, end).length : 0;
    const horizon = Math.max(14, daysToEnd);

    const lines = LINES.map((l) => {
      const first = coverage[l.key]?.first;
      const series = first ? history.filter((d) => d.date >= first).map((d) => ({ date: d.date, value: d[l.key] })) : [];
      const enough = series.length >= MIN_DAYS && series.some((p) => p.value > 0);
      const ahead = enough ? predict(series, horizon) : [];
      const error = enough ? backtest(series) : null;
      const actual = monthRows.filter((d) => d.date < today).reduce((s, d) => s + d[l.key], 0);
      const rest = ahead.filter((p) => p.date >= today && p.date <= end).reduce((s, p) => s + p.value, 0);
      const spread = Math.max(0.1, error?.total ?? 0.25);
      return {
        key: l.key,
        label: l.label,
        target: Number(targets.find((t) => t.line === l.key)?.amount ?? 0) || null,
        actual: monthRows.reduce((s, d) => s + d[l.key], 0),
        daysOfHistory: series.length,
        error,
        projected: current && enough ? actual + rest : null,
        low: current && enough ? actual + rest * (1 - spread) : null,
        high: current && enough ? actual + rest * (1 + spread) : null,
        next14: ahead.slice(0, 14),
      };
    });

    const ready = lines.filter((l) => l.next14.length);
    const sum = (pick: (l: (typeof lines)[number]) => number | null) => lines.reduce((s, l) => s + (pick(l) ?? 0), 0);
    return {
      month,
      today,
      current,
      lines,
      total: {
        target: sum((l) => l.target) || null,
        actual: sum((l) => l.actual),
        // Lines without enough history are counted with their actual sales only, and named in `notForecast`.
        projected: current && ready.length ? sum((l) => l.projected ?? l.actual) : null,
        low: current && ready.length ? sum((l) => l.low ?? l.actual) : null,
        high: current && ready.length ? sum((l) => l.high ?? l.actual) : null,
      },
      next14: ready.length ? ready[0].next14.map((p, i) => ({ date: p.date, value: ready.reduce((s, l) => s + l.next14[i].value, 0) })) : [],
      notForecast: lines.filter((l) => !l.next14.length).map((l) => l.label),
      minDays: MIN_DAYS,
    };
  }

  async saveTargets(month: string, amounts: Record<string, unknown>) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
    const rows = LINES.filter((l) => amounts?.[l.key] !== undefined).map((l) => ({ line: l.key, amount: Number(amounts[l.key] || 0) }));
    if (rows.some((r) => !Number.isFinite(r.amount) || r.amount < 0 || r.amount > 1e11)) throw new BadRequestException('Targets must be positive amounts in rupees');
    await this.prisma.$transaction(
      rows.map((r) =>
        r.amount
          ? this.prisma.monthlyTarget.upsert({ where: { month_line: { month, line: r.line } }, create: { month, ...r }, update: { amount: r.amount } })
          : this.prisma.monthlyTarget.deleteMany({ where: { month, line: r.line } }),
      ),
    );
    return { ok: true };
  }
}
