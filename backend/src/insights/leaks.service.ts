import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { addDays, dateRange, fmtDay, istToday, toDbDate, weekday } from '../common/ist-date';
import { AiService } from '../core/ai.service';
import { GreythrQueryService } from '../connectors/greythr/greythr.query.service';
import { PetpoojaQueryService } from '../connectors/petpooja/petpooja.query.service';
import { RetailQueryService } from '../connectors/retail/retail.query.service';
import { SemnoxQueryService } from '../connectors/semnox/semnox.query.service';
import { ZohoQueryService } from '../connectors/zoho/zoho.query.service';
import { PrismaService } from '../prisma/prisma.service';
import { FeedbackService } from './feedback.service';
import { LINES, RevenueService } from './revenue.service';

export type Leak = {
  key: string;
  kind: 'loss' | 'opportunity' | 'factor';
  area: string;
  title: string;
  impact: number | null; // rupees lost (loss) or within reach (opportunity)
  rough: boolean; // estimate built on assumptions
  evidence: string[];
};
type Fix = { key: string; cause: string; fix: string };
type Advice = { headline: string; fixes: Fix[] };

const lakh = (v: number) => (Math.abs(v) >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : Math.abs(v) >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${Math.round(v / 1000)}k`);
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SYSTEM = `You advise the owner of VGP, a group of leisure properties in Chennai (a theme and water park, an ice rink, an arcade, restaurants and gift shops).
You get a list of places where sales were lost or could be gained in a period, each with a key, the rupee figure and the evidence.
For EACH item return its key, the most likely cause (one sentence, at most 22 words) and one concrete fix the team can start this week (one sentence, at most 25 words).
Base causes on the evidence: day of week, closures, complaints, missed calls, staff attendance. When the cause cannot be known from the data, say what to check first.
Also write a headline: one sentence, at most 26 words, naming the biggest leak and the first thing to do. Use Indian money style (₹, L for lakh).
Do not invent numbers. Never name visitors or staff.`;
const SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    fixes: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, cause: { type: 'string' }, fix: { type: 'string' } }, required: ['key', 'cause', 'fix'], additionalProperties: false } },
  },
  required: ['headline', 'fixes'],
  additionalProperties: false,
};

/** Insights: where sales were lost (or could be gained) in a period, with an AI read on causes and fixes. */
@Injectable()
export class LeaksService {
  private readonly logger = new Logger('Leaks');
  private writing = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly revenue: RevenueService,
    private readonly fnb: PetpoojaQueryService,
    private readonly retail: RetailQueryService,
    private readonly zoho: ZohoQueryService,
    private readonly hr: GreythrQueryService,
    private readonly semnox: SemnoxQueryService,
    private readonly feedback: FeedbackService,
  ) {}

  async find(from: string, to: string): Promise<{ items: Leak[]; days: number; prevFrom: string; prevTo: string }> {
    const n = dateRange(from, to).length;
    if (n > 120) throw new BadRequestException('Pick a period of up to 120 days');
    const prevTo = addDays(from, -1);
    const prevFrom = addDays(from, -n);
    const histFrom = addDays(from, -56); // 8 weeks before the period set the "normal" level per weekday
    const quiet = <T>(p: Promise<T>) => p.catch(() => null);
    const [cur, hist, cov, fnbCur, fnbPrev, retCur, retPrev, z, h, sem, fb] = await Promise.all([
      this.revenue.daily(from, to),
      this.revenue.daily(histFrom, prevTo),
      this.revenue.coverage(),
      quiet(this.fnb.summary({ from, to })),
      quiet(this.fnb.summary({ from: prevFrom, to: prevTo })),
      quiet(this.retail.summary({ from, to })),
      quiet(this.retail.summary({ from: prevFrom, to: prevTo })),
      quiet(this.zoho.summary(from, to, 'ALL')),
      quiet(this.hr.summary(from, to, 'ALL')),
      quiet(this.semnox.summary({ from, to })),
      quiet(this.feedback.byProperty()),
    ]);
    const items: Leak[] = [];

    // 1. Days far below the normal level for that weekday (closures included), per business line.
    for (const l of LINES) {
      const first = cov[l.key]?.first;
      if (!first || first > histFrom) continue; // not enough history to know "normal"
      const normal = Array.from({ length: 7 }, (_, wd) => median(hist.filter((d) => weekday(d.date) === wd).map((d) => d[l.key])));
      const weak = cur
        .map((d) => ({ date: d.date, actual: d[l.key], expected: normal[weekday(d.date)] }))
        .filter((d) => d.expected > 0 && d.actual < d.expected * 0.75);
      const lost = weak.reduce((s, d) => s + d.expected - d.actual, 0);
      if (lost < 5000) continue;
      const closed = weak.filter((d) => d.actual === 0);
      items.push({
        key: `weak:${l.key}`,
        kind: 'loss',
        area: l.label,
        title: `${weak.length} day${weak.length > 1 ? 's' : ''} well below normal${closed.length ? `, ${closed.length} with no sales at all` : ''}`,
        impact: lost,
        rough: false,
        evidence: weak
          .sort((a, b) => b.expected - b.actual - (a.expected - a.actual))
          .slice(0, 6)
          .map((d) => `${DOW[weekday(d.date)]} ${fmtDay(d.date)}: ${lakh(d.actual)} against a normal ${DOW[weekday(d.date)]} of ${lakh(d.expected)}`),
      });
    }

    // 2. Weekdays: a 20% lift is within reach where weekdays earn a small part of a weekend day.
    for (const l of LINES.filter((x) => x.key !== 'fnb' && x.key !== 'retail')) {
      const wk = cur.filter((d) => [0, 6].includes(weekday(d.date))).map((d) => d[l.key]);
      const wd = cur.filter((d) => ![0, 6].includes(weekday(d.date))).map((d) => d[l.key]);
      if (wk.length < 2 || wd.length < 4) continue;
      const aWk = wk.reduce((a, b) => a + b, 0) / wk.length;
      const aWd = wd.reduce((a, b) => a + b, 0) / wd.length;
      if (!aWk || aWd / aWk > 0.45) continue;
      items.push({
        key: `weekday:${l.key}`,
        kind: 'opportunity',
        area: l.label,
        title: `Weekdays earn ${Math.round((aWd / aWk) * 100)}% of a weekend day`,
        impact: aWd * 0.2 * wd.length,
        rough: true,
        evidence: [`Average weekday ${lakh(aWd)} against ${lakh(aWk)} on a weekend day (${wd.length} weekdays in the period).`, `Shown: what 20% more on each weekday would add.`],
      });
    }

    // 3. F&B outlets and retail shops selling less than the period before.
    const falling = (rows: { name: string; cur: number; prev: number }[], area: string, key: string) => {
      for (const r of rows) {
        const drop = r.prev - r.cur;
        if (r.prev < 20000 || drop < 10000 || drop / r.prev < 0.15) continue;
        items.push({
          key: `${key}:${r.name}`,
          kind: 'loss',
          area,
          title: `${r.name} down ${Math.round((drop / r.prev) * 100)}%`,
          impact: drop,
          rough: false,
          evidence: [`${lakh(r.cur)} against ${lakh(r.prev)} in the ${n} days before.`],
        });
      }
    };
    if (fnbCur && fnbPrev) {
      falling(fnbPrev.byOutlet.map((p) => ({ name: p.name, prev: p.sales, cur: fnbCur.byOutlet.find((c) => c.restId === p.restId)?.sales ?? 0 })), 'Food & Beverage', 'outlet');
      const ca = fnbCur.kpis.avgBill;
      const pa = fnbPrev.kpis.avgBill;
      if (pa && ca < pa * 0.95 && fnbCur.kpis.bills > 100) {
        items.push({
          key: 'fnb:avgbill',
          kind: 'loss',
          area: 'Food & Beverage',
          title: `Average bill down ${Math.round(((pa - ca) / pa) * 100)}%`,
          impact: (pa - ca) * fnbCur.kpis.bills,
          rough: false,
          evidence: [`₹${Math.round(ca)} per bill against ₹${Math.round(pa)} before, over ${fnbCur.kpis.bills.toLocaleString('en-IN')} bills.`],
        });
      }
    }
    if (retCur && retPrev) falling(retPrev.byShop.map((p) => ({ name: p.label, prev: p.sales, cur: retCur.byShop.find((c) => c.label === p.label)?.sales ?? 0 })), 'Retail', 'shop');

    // 4. Calls and leads that never became bookings (rough: uses this period's conversion and average ticket bill).
    if (z) {
      const conv = z.kpis.leads ? z.kpis.ticketPurchased / z.kpis.leads : 0;
      const avgTicket = sem?.kpis.avgBill ?? 0;
      if (z.kpis.missed >= 20) {
        items.push({
          key: 'calls:missed',
          kind: 'loss',
          area: 'Leads & Calls',
          title: `${z.kpis.missed.toLocaleString('en-IN')} incoming calls missed (${Math.round(z.kpis.missedRate * 100)}%)`,
          impact: conv && avgTicket ? z.kpis.missed * conv * avgTicket : null,
          rough: true,
          evidence: [
            `${z.kpis.inbound.toLocaleString('en-IN')} calls answered, ${z.kpis.missed.toLocaleString('en-IN')} missed.`,
            ...z.byProperty.filter((p) => p.missed).sort((a, b) => b.missed - a.missed).slice(0, 3).map((p) => `${p.name}: ${p.missed} missed of ${p.inbound + p.missed}`),
            conv && avgTicket ? `Estimate: missed calls × ${(conv * 100).toFixed(1)}% lead-to-ticket rate × ${lakh(avgTicket)} average ticket bill.` : 'No rupee estimate: conversion or ticket value not known.',
          ],
        });
      }
      if (z.kpis.newUntouched >= 20) {
        items.push({
          key: 'leads:untouched',
          kind: 'loss',
          area: 'Leads & Calls',
          title: `${z.kpis.newUntouched.toLocaleString('en-IN')} new leads not contacted yet`,
          impact: conv && avgTicket ? z.kpis.newUntouched * conv * avgTicket : null,
          rough: true,
          evidence: [`Leads still in "New Leads" status. ${z.kpis.ticketPurchased.toLocaleString('en-IN')} of ${z.kpis.leads.toLocaleString('en-IN')} leads bought tickets in this period.`],
        });
      }
    }

    // 5. Factors behind lost sales: staff attendance and what visitors complain about.
    for (const g of h?.byGroup ?? []) {
      if (g.employees >= 10 && g.rate > 0 && g.rate < 0.65) {
        items.push({ key: `staff:${g.code}`, kind: 'factor', area: 'Staff', title: `${g.name.split(' (')[0]}: attendance ${Math.round(g.rate * 100)}%`, impact: null, rough: false, evidence: [`${g.absent} absent days, ${g.leave} leave days and ${g.late} late check-ins across ${g.employees} staff.`] });
      }
    }
    for (const p of fb?.properties ?? []) {
      const top = (p.latest?.themes ?? []).filter((t) => t.negatives >= 3).slice(0, 3);
      if (!top.length) continue;
      items.push({
        key: `voice:${p.code}`,
        kind: 'factor',
        area: `${p.name} visitors`,
        title: `Top complaints: ${top.map((t) => t.label.toLowerCase()).join(', ')}`,
        impact: null,
        rough: false,
        evidence: top.map((t) => `${t.label} (${t.negatives})${t.summary ? `: ${t.summary}` : ''}`),
      });
    }

    const order = { loss: 0, opportunity: 1, factor: 2 } as const;
    items.sort((a, b) => order[a.kind] - order[b.kind] || (b.impact ?? 0) - (a.impact ?? 0));
    return { items, days: n, prevFrom, prevTo };
  }

  async overview(from: string, to: string) {
    const today = istToday();
    if (to >= today) to = addDays(today, -1); // finished days only
    if (to < from) throw new BadRequestException('Pick a period with at least one finished day');
    const { items, days, prevFrom, prevTo } = await this.find(from, to);
    const advice = await this.prisma.insightReport.findFirst({ where: { kind: 'leaks', periodFrom: toDbDate(from), periodTo: toDbDate(to) }, orderBy: { createdAt: 'desc' }, select: { data: true, source: true, createdAt: true } });
    const stale = !advice || (advice.source !== 'ai' && Date.now() - advice.createdAt.getTime() > 3_600_000);
    const writing = stale && items.length > 0 && this.ai.configured();
    if (writing) void this.write(from, to, items);
    return {
      from,
      to,
      days,
      prevFrom,
      prevTo,
      totalLoss: items.filter((i) => i.kind === 'loss').reduce((s, i) => s + (i.impact ?? 0), 0),
      totalOpportunity: items.filter((i) => i.kind === 'opportunity').reduce((s, i) => s + (i.impact ?? 0), 0),
      items,
      advice: advice ? (advice.data as Advice) : null,
      adviceAt: advice?.createdAt ?? null,
      writing,
    };
  }

  private async write(from: string, to: string, items: Leak[]) {
    const key = `${from}:${to}`;
    if (this.writing.has(key)) return;
    this.writing.add(key);
    try {
      const facts = items.slice(0, 25).map((i) => ({ key: i.key, type: i.kind, area: i.area, what: i.title, rupees: i.impact == null ? null : lakh(i.impact), estimate: i.rough, evidence: i.evidence }));
      const ai = await this.ai.json<Advice>(SYSTEM, JSON.stringify({ period: `${from} to ${to}`, items: facts }, null, 1), SCHEMA, 'medium');
      const data: Advice = ai
        ? { headline: ai.headline.slice(0, 280), fixes: ai.fixes.filter((f) => items.some((i) => i.key === f.key)).map((f) => ({ key: f.key, cause: f.cause.slice(0, 240), fix: f.fix.slice(0, 260) })) }
        : { headline: items[0] ? `Biggest leak: ${items[0].area} – ${items[0].title}${items[0].impact ? ` (${lakh(items[0].impact)})` : ''}.` : 'No clear leaks found in this period.', fixes: [] };
      await this.prisma.insightReport.create({ data: { kind: 'leaks', periodFrom: toDbDate(from), periodTo: toDbDate(to), title: 'Where sales are slipping', text: data.headline, data: data as unknown as Prisma.InputJsonValue, source: ai ? 'ai' : 'basic' } });
    } catch (e) {
      this.logger.error(`Leak advice ${from}–${to} failed: ${(e as Error).message}`);
    } finally {
      this.writing.delete(key);
    }
  }
}
