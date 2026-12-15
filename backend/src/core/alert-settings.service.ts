import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Mail kinds a recipient can choose. */
export const TOPICS = [
  { key: 'sync', label: 'Data stopped', hint: 'A source stops syncing or sends no data, and when it recovers' },
  { key: 'daily', label: 'Daily summary', hint: 'Yesterday’s revenue, calls, staff and open issues, every morning' },
  { key: 'weekly', label: 'Weekly insight', hint: 'What changed last week and likely reasons' },
  { key: 'sales', label: 'Sales drop', hint: 'Yesterday was far below the usual level for that weekday' },
  { key: 'feedback', label: 'Visitor complaints', hint: 'A complaint keeps repeating, or a serious one appears' },
  { key: 'review', label: 'Low Google review', hint: 'A new 1–2 star review' },
] as const;
export type Topic = (typeof TOPICS)[number]['key'];
export const TOPIC_KEYS: string[] = TOPICS.map((t) => t.key);

/** Sources that sync on a schedule, with the delay (minutes) after which they count as stopped. */
export const WATCHED = [
  { code: 'semnox', property: 'WW', label: 'Tickets – Wonder World (Semnox)', maxAgeMin: 190, dataTable: 'semnox' },
  { code: 'semnox', property: 'IR', label: 'Tickets – Ice Rink (Semnox)', maxAgeMin: 190, dataTable: 'semnox' },
  { code: 'funsquare', label: 'Velocity Arcade (FunSquare)', maxAgeMin: 60, dataTable: 'funsquare' },
  { code: 'petpooja', label: 'Food & Beverage (Petpooja)', maxAgeMin: 100, dataTable: 'petpooja' },
  { code: 'petpooja_retail', label: 'Retail (Petpooja)', maxAgeMin: 190, dataTable: 'retail' },
  { code: 'zoho', label: 'Leads & Calls (Zoho)', maxAgeMin: 60, dataTable: 'zoho' },
  { code: 'greythr', label: 'Staff & Attendance (greytHR)', maxAgeMin: 190 },
  { code: 'gbp', label: 'Google Reviews', maxAgeMin: 190 },
] as { code: string; property?: string; label: string; maxAgeMin: number; dataTable?: string }[];
export const watchKey = (w: { code: string; property?: string }) => (w.property ? `${w.code}:${w.property}` : w.code);

export type AlertSettings = {
  enabled: Record<Topic, boolean>; // alert kinds switched on (bell and mail)
  mutedSources: string[]; // watch keys that should not raise alerts
  noDataDays: number; // sync works but no sales for this many full days
  reminderHours: number; // repeat the mail while a source is still down
  dailyHour: number; // IST hour
  weeklyDay: number; // 0 = Sunday
  weeklyHour: number;
  salesDropPct: number;
  repeatCount: number; // complaints on one theme that count as "repeating"
};

export const DEFAULTS: AlertSettings = {
  enabled: { sync: true, daily: true, weekly: true, sales: true, feedback: true, review: true },
  mutedSources: [],
  noDataDays: 2,
  reminderHours: 24,
  dailyHour: 8,
  weeklyDay: 1,
  weeklyHour: 9,
  salesDropPct: 30,
  repeatCount: 3,
};

const LIMITS: Partial<Record<keyof AlertSettings, [number, number]>> = {
  noDataDays: [1, 14],
  reminderHours: [1, 168],
  dailyHour: [0, 23],
  weeklyDay: [0, 6],
  weeklyHour: [0, 23],
  salesDropPct: [5, 95],
  repeatCount: [2, 100],
};

@Injectable()
export class AlertSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<AlertSettings> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: 'alerts' } });
    const v = (row?.value ?? {}) as Partial<AlertSettings>;
    return { ...DEFAULTS, ...v, enabled: { ...DEFAULTS.enabled, ...(v.enabled ?? {}) } };
  }

  async save(b: Partial<AlertSettings>) {
    const next = await this.get();
    for (const [k, [min, max]] of Object.entries(LIMITS) as [keyof AlertSettings, [number, number]][]) {
      if (b[k] === undefined) continue;
      const v = Number(b[k]);
      if (!Number.isInteger(v) || v < min || v > max) throw new BadRequestException(`${k} must be a whole number from ${min} to ${max}`);
      (next as Record<string, unknown>)[k] = v;
    }
    if (b.enabled) for (const t of TOPICS) if (typeof b.enabled[t.key] === 'boolean') next.enabled[t.key] = b.enabled[t.key];
    if (Array.isArray(b.mutedSources)) next.mutedSources = WATCHED.map(watchKey).filter((k) => b.mutedSources!.includes(k));
    await this.put('alerts', next);
    return next;
  }

  // ---- generic state (e.g. "daily summary sent for 2026-12-16") ----
  async state<T>(key: string): Promise<T | null> {
    return ((await this.prisma.appSetting.findUnique({ where: { key } }))?.value as T) ?? null;
  }
  async put(key: string, value: unknown) {
    const v = value as Prisma.InputJsonValue;
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
  }
}
