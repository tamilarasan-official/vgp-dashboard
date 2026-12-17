import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CoasterChart, type CoasterDay } from '@/components/coaster-chart';
import { DetailTable } from '@/components/detail-table';
import { apiGet, can, fmtDateTime, fmtINR, fmtINRShort, fmtInt, getMe, pctChange } from '@/lib/api';
import { addDays, fmtDay, istToday, RANGES, resolveRange } from '@/lib/dates';
import { AssistantChat } from './_assistant/assistant-chat';
import { ExportLinks } from '@/components/export-links';
import { ArrowUpRight, Calendar, Card, Donut, Funnel, HBars, Meter, Pill, RangeTabs, RoundLink, Ticks, Tile } from '@/components/ui';

type Fs = { lastSyncedAt: string | null; kpis: { grandTotal: number; gamePlays: number; cardsIssued: number }; daily: { date: string; grandTotal: number }[] };
type Zoho = {
  lastSyncedAt: string | null;
  kpis: { leads: number; interested: number; ticketPurchased: number; newUntouched: number; notInterested: number; inbound: number; missed: number; missedRate: number; outbound: number };
  byProperty: { code: string; name: string; leads: number; inbound: number; missed: number }[];
  leadsBySource: { source: string; leads: number }[];
  daily: { date: string; leads: number; inbound: number; missed: number }[];
};
type Hr = {
  lastSyncedAt: string | null;
  kpis: { activeEmployees: number; attendanceRate: number; lateIns: number; joiners: number; leavers: number };
  byGroup: { code: string; name: string; employees: number; rate: number; present: number; absent: number; leave: number; late: number }[];
  byShift?: { shift: string; group: string; employees: number; rate: number; absent: number; late: number; avgInTime: string | null }[];
  daily: { date: string; present: number; absent: number; leave: number }[];
};
type Mix = { label: string; sales: number; bills: number };
type Fnb = {
  lastSyncedAt: string | null;
  kpis: { sales: number; bills: number; avgBill: number; cancelled: number };
  previous: { sales: number; bills: number; avgBill: number };
  daily: { date: string; sales: number; bills: number }[];
  byOutlet: { restId: string; name: string; propertyCode: string | null; sales: number; bills: number }[];
  byProperty: { code: string; sales: number; bills: number }[];
  byPayment: Mix[];
  byOrderType: Mix[];
};
type Sem = { lastSyncedAt: string | null; kpis: { sales: number; bills: number }; previous: { sales: number }; daily: { date: string; sales: number }[]; byProperty: { code: string; sales: number }[] };
type Ret = { lastSyncedAt: string | null; kpis: { sales: number }; previous: { sales: number }; daily: { date: string; sales: number }[]; byProperty: { code: string; sales: number }[]; byShop: { label: string; sales: number }[] };
type Gbp = {
  connected: boolean;
  overall: { rating: number | null; unanswered90d: number };
  kpis: { reviews: number; rating: number | null; replied: number; negative: number };
  previous?: { reviews: number; rating: number | null };
  stars?: { stars: number; count: number }[];
  locations?: { id: string; title: string; city: string | null; property: string | null; rating: number | null; total: number; new: number; newRating: number | null; unanswered: number; lastReview: string | null }[];
  recent?: { id: string; location: string; stars: number; comment: string | null; at: string; reply: string | null }[];
};
type UploadRow = { uploadedAt: string; fileName: string; uploadedBy: { name: string } };
type Health = { sources: { code: string; name: string; status: string }[] };

const PROPS = [
  { code: 'WW', name: 'Wonder World' },
  { code: 'IR', name: 'Ice Rink' },
  { code: 'VEL', name: 'Velocity' },
  { code: 'FLY', name: 'Fly Dining' },
  { code: 'OUT', name: 'Roadside outlets' },
];
const PROP_NAME: Record<string, string> = { WW: 'Wonder World', IR: 'Ice Rink', VEL: 'Velocity', FLY: 'Fly Dining', OUT: 'Roadside', UNASSIGNED: 'Not mapped' };
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const STATUS: Record<string, [string, string]> = { live: ['Live', '#3ecf8e'], access_confirmed: ['Upload', '#a78bfa'], pending: ['Awaiting', '#f97316'] };
const SOURCE_SYNC: Record<string, string> = { funsquare: 'Velocity · every 15 min', petpooja: 'F&B outlets · every 30 min', zoho: 'Leads & calls · every 15 min', greythr: 'Attendance · hourly', tally: 'Accounts · Excel upload', thoughtmetrics: 'Feedback · upload', semnox: 'Tickets · hourly', petpooja_retail: 'Retail shops · hourly', gbp: 'Google reviews · hourly' };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; cal?: string }> }) {
  const me = await getMe();
  if (!can(me, 'overview')) {
    // Users without the overview go to the first page they can open.
    const first = [['tickets', '/tickets'], ['fnb', '/fnb'], ['velocity', '/velocity'], ['retail', '/retail'], ['crm', '/crm'], ['reviews', '/reviews'], ['hr', '/hr'], ['tally.view', '/tally'], ['tally.upload', '/tally'], ['feedback.view', '/feedback'], ['feedback.upload', '/feedback'], ['users', '/admin/users']].find(([p]) => can(me, p));
    redirect(first ? first[1] : '/no-access');
  }

  const sp = await searchParams;
  const r = resolveRange(sp.range, sp.from, sp.to);
  const today = istToday();
  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
  const prevTo = addDays(r.from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const yesterday = addDays(today, -1);
  const hrTo = r.to > yesterday ? yesterday : r.to;
  const hrFrom = r.from > hrTo ? hrTo : r.from;
  // The bar chart shows at least 14 days, ending on the last day of the range.
  const chartFrom = days < 14 ? addDays(r.to, -13) : r.from;
  // The previous period of the same length as the chart, drawn as the dashed track.
  const chartDays = Math.round((Date.parse(r.to) - Date.parse(chartFrom)) / 86_400_000) + 1;
  const pcTo = addDays(chartFrom, -1);
  const pcFrom = addDays(pcTo, -(chartDays - 1));
  const calMonth = /^\d{4}-\d{2}$/.test(sp.cal ?? '') && `${sp.cal}-01` <= today ? sp.cal! : r.to.slice(0, 7);

  // Everything in one round, so the page waits only for the slowest call.
  const [[fs, fsPrev, z, zPrev, hr, fnb, fsChart, fnbChart, tally, feedback, health, assistant, sem, semChart, ret, retChart], [pcFs, pcFnb, pcSem, pcRet], gbp] = await Promise.all([
    Promise.all([
    apiGet<Fs>(`/funsquare/summary?from=${r.from}&to=${r.to}`),
    apiGet<Fs>(`/funsquare/summary?from=${prevFrom}&to=${prevTo}`),
    apiGet<Zoho>(`/zoho/summary?from=${r.from}&to=${r.to}`),
    apiGet<Zoho>(`/zoho/summary?from=${prevFrom}&to=${prevTo}`),
    apiGet<Hr>(`/greythr/summary?from=${hrFrom}&to=${hrTo}`),
    apiGet<Fnb>(`/petpooja/summary?from=${r.from}&to=${r.to}`),
    chartFrom === r.from ? null : apiGet<Fs>(`/funsquare/summary?from=${chartFrom}&to=${r.to}`),
    chartFrom === r.from ? null : apiGet<Fnb>(`/petpooja/summary?from=${chartFrom}&to=${r.to}`),
    apiGet<UploadRow[]>('/uploads/tally'),
    apiGet<UploadRow[]>('/uploads/thoughtmetrics'),
    apiGet<Health>('/health'),
    apiGet<{ enabled: boolean }>('/assistant/status'),
    apiGet<Sem>(`/semnox/summary?from=${r.from}&to=${r.to}`),
    chartFrom === r.from ? null : apiGet<Sem>(`/semnox/summary?from=${chartFrom}&to=${r.to}`),
    apiGet<Ret>(`/retail/summary?from=${r.from}&to=${r.to}`),
    chartFrom === r.from ? null : apiGet<Ret>(`/retail/summary?from=${chartFrom}&to=${r.to}`),
    ]),
    Promise.all([
      apiGet<Fs>(`/funsquare/summary?from=${pcFrom}&to=${pcTo}`),
      apiGet<Fnb>(`/petpooja/summary?from=${pcFrom}&to=${pcTo}`),
      apiGet<Sem>(`/semnox/summary?from=${pcFrom}&to=${pcTo}`),
      apiGet<Ret>(`/retail/summary?from=${pcFrom}&to=${pcTo}`),
    ]),
    can(me, 'reviews') ? apiGet<Gbp>(`/gbp/summary?from=${r.from}&to=${r.to}`) : null,
  ]);

  const vel = fs?.kpis.grandTotal ?? 0;
  const velPrev = fsPrev?.kpis.grandTotal ?? 0;
  const fnbSales = fnb?.kpis.sales ?? 0;
  const tix = sem?.kpis.sales ?? 0;
  const retail = ret?.kpis.sales ?? 0;
  const total = vel + fnbSales + tix + retail;
  const totalPrev = velPrev + (fnb?.previous.sales ?? 0) + (sem?.previous.sales ?? 0) + (ret?.previous.sales ?? 0);

  // daily revenue for the chart (Velocity + F&B + Tickets, F&B shown as the lower part of each bar)
  const cFs = fsChart ?? fs;
  const cFnb = fnbChart ?? fnb;
  const cSem = semChart ?? sem;
  const cRet = retChart ?? ret;
  const chart: { date: string; vel: number; fnb: number; tix: number; ret: number }[] = [];
  for (let d = chartFrom; d <= r.to; d = addDays(d, 1)) {
    chart.push({ date: d, vel: cFs?.daily.find((x) => x.date === d)?.grandTotal ?? 0, fnb: cFnb?.daily.find((x) => x.date === d)?.sales ?? 0, tix: cSem?.daily.find((x) => x.date === d)?.sales ?? 0, ret: cRet?.daily.find((x) => x.date === d)?.sales ?? 0 });
  }
  const coaster: CoasterDay[] = chart.map((d, i) => {
    const pd = addDays(pcFrom, i);
    const prev = (pcFs?.daily.find((x) => x.date === pd)?.grandTotal ?? 0) + (pcFnb?.daily.find((x) => x.date === pd)?.sales ?? 0) + (pcSem?.daily.find((x) => x.date === pd)?.sales ?? 0) + (pcRet?.daily.find((x) => x.date === pd)?.sales ?? 0);
    return {
      date: d.date,
      label: d.date === today ? 'Today' : fmtDay(d.date).replace(/ \w+$/, (m) => (d.date.endsWith('-01') || i === 0 ? m : '')),
      value: d.vel + d.fnb + d.tix + d.ret,
      prev: pcFs || pcFnb || pcSem || pcRet ? prev : null,
      prevDate: pd,
      running: d.date === today,
      parts: [
        { label: 'Tickets (Semnox)', value: d.tix },
        { label: 'Velocity Arcade', value: d.vel },
        { label: 'Food & Beverage', value: d.fnb },
        { label: 'Retail', value: d.ret },
      ],
    };
  });
  const lastDay = chart[chart.length - 1];
  const prevDay = chart[chart.length - 2];
  const lastTotal = lastDay ? lastDay.vel + lastDay.fnb + lastDay.tix + lastDay.ret : 0;
  const prevDayTotal = prevDay ? prevDay.vel + prevDay.fnb + prevDay.tix + prevDay.ret : 0;

  const conv = z && z.kpis.leads ? z.kpis.ticketPurchased / z.kpis.leads : 0;
  const leadsChange = pctChange(z?.kpis.leads ?? 0, zPrev?.kpis.leads ?? 0);
  const fnbByProp = new Map((fnb?.byProperty ?? []).map((p) => [p.code, p.sales]));
  const unassignedFnb = fnbByProp.get('UNASSIGNED') ?? 0;
  const sources = health?.sources ?? [];
  const live = sources.filter((s) => s.status === 'live').length;
  const lastSync: Record<string, string | null | undefined> = { semnox: sem?.lastSyncedAt, petpooja_retail: ret?.lastSyncedAt, funsquare: fs?.lastSyncedAt, petpooja: fnb?.lastSyncedAt, zoho: z?.lastSyncedAt, greythr: hr?.lastSyncedAt };
  const sourceRows = [...sources].sort((a, b) => ['live', 'access_confirmed', 'pending'].indexOf(a.status) - ['live', 'access_confirmed', 'pending'].indexOf(b.status));

  // plain-language summary built from the numbers
  const [leadName, leadValue] = ([['Velocity Arcade', vel], ['Food & Beverage', fnbSales], ['Tickets & Rides', tix], ['Retail', retail]] as [string, number][]).sort((a, b) => b[1] - a[1])[0];
  const leader = `${leadName} (${total ? Math.round((leadValue / total) * 100) : 0}%)`;
  const avgChange = pctChange(fnb?.kpis.avgBill ?? 0, fnb?.previous.avgBill ?? 0);
  const billChange = pctChange(fnb?.kpis.bills ?? 0, fnb?.previous.bills ?? 0);
  const totalChange = pctChange(total, totalPrev);
  const missedRate = z?.kpis.missedRate ?? 0;
  const topOutlet = fnb?.byOutlet[0];

  const fnbMix = ['WW', 'VEL', 'IR', 'FLY', 'OUT', 'UNASSIGNED'].map((c) => ({ label: `F&B · ${PROP_NAME[c]}`, value: fnbByProp.get(c) ?? 0 })).filter((x) => x.value > 0);
  const rangeText = `${fmtDay(r.from)}${r.from !== r.to ? ` – ${fmtDay(r.to)}` : ''} ${r.to.slice(0, 4)}`;
  const dayHref = (d: string) => `/?range=custom&from=${d}&to=${d}`;
  const monthShift = (n: number) => {
    const [y, m] = calMonth.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + n, 1));
    return dt.toISOString().slice(0, 7);
  };
  const keep = new URLSearchParams(Object.entries({ range: r.key, from: r.key === 'custom' ? r.from : undefined, to: r.key === 'custom' ? r.to : undefined }).filter(([, v]) => v) as [string, string][]);
  const calHref = (m: string) => `/?${keep}&cal=${m}`;
  const canNext = `${monthShift(1)}-01` <= today;

  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      {/* ROW 1: revenue chart + calendar */}
      <div className="grid gap-4 xl:grid-cols-[1fr_350px]">
        <Card
          title="Revenue"
          sources={['funsquare', 'petpooja', 'semnox', 'retail']}
          right={<RangeTabs ranges={RANGES} current={r.key} base="/" />}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[40px] font-light leading-none tracking-tight tabular-nums">{fmtINR(total)}</span>
            <Pill value={totalChange} />
            <span className="text-[13px] text-muted">
              vs {fmtINRShort(totalPrev)} in the previous {days} day{days > 1 ? 's' : ''}
              {r.to === today ? ' · today still running' : ''}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-muted">
            <span className="self-center">{r.label} · {rangeText}</span>
            <span>Tickets (Semnox) {fmtINRShort(tix)}</span>
            <span>Velocity Arcade {fmtINRShort(vel)}</span>
            <span>Food &amp; Beverage {fmtINRShort(fnbSales)}</span>
            <span>Retail {fmtINRShort(retail)}</span>
            <span className="sm:ml-auto">
              <ExportLinks from={r.from} to={r.to} />
            </span>
          </div>
          <div className="mt-4">
            <CoasterChart data={coaster} prevLabel={`Previous ${chartDays} days`} height={300} />
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <RoundLink href={calHref(monthShift(-1))} title="Previous month">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="m15 6-6 6 6 6" />
              </svg>
            </RoundLink>
            <h2 className="text-base">{new Date(`${calMonth}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
            {canNext ? (
              <RoundLink href={calHref(monthShift(1))} title="Next month">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </RoundLink>
            ) : (
              <span className="h-10 w-10" />
            )}
          </div>
          <div className="mt-5">
            <Calendar month={calMonth} from={r.from} to={r.to} today={today} hrefFor={dayHref} />
          </div>
          <div className="mt-5 flex items-center gap-3.5 rounded-[20px] border border-line bg-background px-4 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line text-muted">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M5 20V10M10 20V4M15 20v-7M20 20V8" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="text-[28px] font-light leading-none tabular-nums">{fmtINRShort(lastTotal)}</div>
              <div className="mt-1 text-[11.5px] text-muted">
                {lastDay ? new Date(`${lastDay.date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''}
                {lastDay?.date === today ? ' · so far today' : ' · revenue'}
              </div>
            </div>
            <span className="ml-auto self-start">
              <Pill value={pctChange(lastTotal, prevDayTotal)} />
            </span>
          </div>
          <p className="mt-2 text-center text-[11px] text-muted">Pick a day to see it · vs the day before</p>
        </Card>
      </div>

      {/* ROW 2: summary, revenue mix, data sources */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card
          title={
            <span className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="#8fbcff" aria-hidden>
                <path d="M12 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l1 2.5 2.5 1-2.5 1L19 22l-1-2.5-2.5-1 2.5-1z" />
              </svg>
              At a glance
            </span>
          }
          right={
            <RoundLink href="/ai-analytics" title="AI Analytics">
              <ArrowUpRight />
            </RoundLink>
          }
        >
          <h3 className="text-sm font-medium">Summary · {r.label.toLowerCase()}</h3>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Revenue is <b className="font-medium text-foreground">{fmtINRShort(total)}</b>
            {totalChange != null && <> ({totalChange >= 0 ? 'up' : 'down'} {Math.abs(totalChange * 100).toFixed(0)}%)</>}, led by <b className="font-medium text-foreground">{leader}</b>.{' '}
            {avgChange != null && billChange != null && (
              <>
                F&amp;B average bill is {avgChange >= 0 ? 'up' : 'down'} <b className="font-medium text-foreground">{Math.abs(avgChange * 100).toFixed(1)}%</b> and bills are {billChange >= 0 ? 'up' : 'down'} {Math.abs(billChange * 100).toFixed(0)}%
                {topOutlet ? <>; top outlet is {topOutlet.name}</> : null}.{' '}
              </>
            )}
            {missedRate >= 0.3 ? (
              <>
                <b className="font-medium text-foreground">{pct(missedRate)} of inbound calls were missed</b> – the biggest leak in the lead funnel.{' '}
              </>
            ) : (
              <>Missed calls are at {pct(missedRate)}. </>
            )}
            Staff attendance is <b className="font-medium text-foreground">{pct(hr?.kpis.attendanceRate ?? 0)}</b>.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Tile label="Missed calls" value={fmtInt(z?.kpis.missed ?? 0)} chip={pct(missedRate)} chipCls={missedRate >= 0.3 ? 'bg-rose-500 text-[#2a0410]' : 'bg-amber-400 text-[#2a1a00]'} />
            <Tile label="New leads" value={fmtInt(z?.kpis.leads ?? 0)} chip={leadsChange == null ? undefined : `${leadsChange >= 0 ? '▲' : '▼'} ${Math.abs(leadsChange * 100).toFixed(0)}%`} chipCls={leadsChange != null && leadsChange < 0 ? 'bg-rose-500 text-[#2a0410]' : 'bg-emerald-500 text-[#03230f]'} />
          </div>
          <AssistantChat enabled={!!assistant?.enabled} />
        </Card>

        <Card title="Revenue mix" right={<span className="rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background">{r.label}</span>}>
          <Donut
            center={fmtINRShort(total)}
            centerSub="connected"
            format={fmtINRShort}
            items={[
              { label: 'Velocity Arcade', value: vel },
              ...fnbMix,
              ...(sem?.byProperty ?? []).filter((x) => x.sales > 0).map((x) => ({ label: `Tickets · ${PROP_NAME[x.code] ?? x.code}`, value: x.sales })),
              ...(ret?.byShop ?? []).filter((x) => x.sales > 0).map((x) => ({ label: `Retail · ${x.label}`, value: x.sales })),
            ]}
          />
          <div className="mt-4 flex gap-2.5 rounded-2xl border border-line bg-subtle px-4 py-3 text-[12.5px] leading-relaxed text-muted">
            <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            Tickets cover Wonder World and Ice Rink (Semnox). Retail = Souvenir, Dress and Carnival Games shops.
          </div>
        </Card>

        <Card
          title="Data sources"
          right={
            can(me, 'settings') ? (
              <RoundLink href="/admin/sources" title="Data Sources">
                <ArrowUpRight />
              </RoundLink>
            ) : null
          }
        >
          <div className="flex items-center gap-3 rounded-full border border-line bg-background px-4 py-2.5 text-[12.5px] text-muted">
            Connected
            <Ticks filled={live} total={sources.length || 1} />
            <b className="font-semibold text-foreground tabular-nums">
              {live} / {sources.length}
            </b>
          </div>
          <ul className="mt-2">
            {sourceRows.slice(0, 6).map((s) => {
              const [label, color] = STATUS[s.status] ?? STATUS.pending;
              const t = lastSync[s.code];
              return (
                <li key={s.code} className="grid grid-cols-[1fr_auto_74px] items-center gap-3 border-b border-line py-2.5 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-medium">{s.name.split(' (')[0]}</div>
                    <div className="truncate text-[11.5px] text-muted">{SOURCE_SYNC[s.code] ?? ''}</div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-subtle px-2.5 py-1 text-xs">
                    <i className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                    {label}
                  </span>
                  <span className="text-right text-xs text-muted tabular-nums">{t ? fmtDateTime(t).split(', ').pop() : s.status === 'pending' ? 'soon' : '–'}</span>
                </li>
              );
            })}
          </ul>
          {sourceRows.length > 6 && <p className="mt-1 text-xs text-muted">+ {sourceRows.length - 6} more</p>}
          <DetailTable
            title="Every source"
            columns={[{ label: 'Source' }, { label: 'What and how often' }, { label: 'Status' }, { label: 'Last update', num: true }]}
            rows={sourceRows.map((x) => [x.name, <span key="w" className="text-muted">{SOURCE_SYNC[x.code] ?? ''}</span>, (STATUS[x.status] ?? STATUS.pending)[0], lastSync[x.code] ? fmtDateTime(lastSync[x.code]!) : '–'])}
          />
        </Card>
      </div>

      {/* ROW 3: funnel, top outlets, properties */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card title="Lead → ticket funnel" sources={['zoho']} right={<RoundLink href="/crm" title="Leads & Calls"><ArrowUpRight /></RoundLink>}>
          <Funnel
            steps={[
              { label: 'New leads', value: z?.kpis.leads ?? 0 },
              { label: 'Followed up', value: Math.max(0, (z?.kpis.leads ?? 0) - (z?.kpis.newUntouched ?? 0)) },
              { label: 'Interested', value: (z?.kpis.interested ?? 0) + (z?.kpis.ticketPurchased ?? 0) },
              { label: 'Bought tickets', value: z?.kpis.ticketPurchased ?? 0 },
            ]}
          />
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <Tile label="Answered" value={fmtInt(z?.kpis.inbound ?? 0)} />
            <Tile label="Missed" value={fmtInt(z?.kpis.missed ?? 0)} valueCls={missedRate >= 0.3 ? 'text-rose-500' : ''} />
            <Tile label="Outgoing" value={fmtInt(z?.kpis.outbound ?? 0)} />
          </div>
          <p className="mt-3 text-xs text-muted">{pct(conv)} of leads marked “ticket purchased” in Zoho.</p>
        </Card>

        <Card title="Top F&B outlets" sources={['petpooja']} right={<RoundLink href="/fnb" title="Food & Beverage"><ArrowUpRight /></RoundLink>}>
          <HBars
            rows={(fnb?.byOutlet ?? []).map((o) => ({ label: o.name, value: o.sales, sub: `${o.propertyCode ? PROP_NAME[o.propertyCode] : 'Not mapped'} · ${fmtInt(o.bills)} bills` }))}
            format={fmtINRShort}
            color="linear-gradient(90deg,#f97316,#fdba74)"
            limit={6}
            sub
          />
          <div className="mt-4 rounded-2xl border border-line bg-subtle px-4 py-3 text-[12.5px] text-muted">
            Avg bill <b className="font-medium text-foreground">{fmtINR(fnb?.kpis.avgBill ?? 0)}</b>
            {avgChange != null && <> ({avgChange >= 0 ? '▲' : '▼'} {Math.abs(avgChange * 100).toFixed(1)}%)</>}
            {(fnb?.byPayment ?? []).slice(0, 3).map((p) => (
              <span key={p.label}>
                {' '}· {p.label} {fnbSales ? Math.round((p.sales / fnbSales) * 100) : 0}%
              </span>
            ))}
          </div>
        </Card>

        <Card title="Properties" right={<span className="text-xs text-muted">{r.label}</span>}>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-[10.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="pb-2 font-medium">Property</th>
                  <th className="pb-2 text-right font-medium">Revenue</th>
                  <th className="pb-2 text-right font-medium">Leads</th>
                  <th className="pb-2 text-right font-medium">Missed</th>
                  <th className="pb-2 pl-3 font-medium">Attendance</th>
                </tr>
              </thead>
              <tbody>
                {PROPS.map((p) => {
                  const rev = (p.code === 'VEL' ? vel : 0) + (fnbByProp.get(p.code) ?? 0) + (sem?.byProperty.find((x) => x.code === p.code)?.sales ?? 0) + (ret?.byProperty.find((x) => x.code === p.code)?.sales ?? 0);
                  const zp = z?.byProperty.find((x) => x.code === p.code);
                  const mr = zp && zp.inbound + zp.missed ? zp.missed / (zp.inbound + zp.missed) : null;
                  const g = hr?.byGroup.find((x) => x.code === p.code);
                  return (
                    <tr key={p.code} className="border-t border-line">
                      <td className="py-2.5 pr-2">{p.name}</td>
                      <td className="text-right tabular-nums">{rev ? fmtINRShort(rev) : <span className="text-muted">{p.code === 'FLY' ? 'soon' : '–'}</span>}</td>
                      <td className="text-right tabular-nums">{zp?.leads ? fmtInt(zp.leads) : <span className="text-muted">–</span>}</td>
                      <td className="text-right tabular-nums">{mr == null ? <span className="text-muted">–</span> : <span className={mr >= 0.3 ? 'text-rose-500' : mr >= 0.2 ? 'text-amber-500' : 'text-emerald-500'}>{pct(mr)}</span>}</td>
                      <td className="pl-3">
                        {g?.employees ? (
                          <div className="flex items-center gap-2">
                            <div className="w-14">
                              <Meter value={g.rate} color={g.rate >= 0.65 ? '#3ecf8e' : '#facc15'} />
                            </div>
                            <span className="tabular-nums">{pct(g.rate)}</span>
                          </div>
                        ) : (
                          <span className="text-muted">–</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            Revenue = Velocity (FunSquare) + F&amp;B outlets mapped to the property + tickets (Semnox) + retail shops.
            {unassignedFnb > 0 && (
              <>
                {' '}
                <b className="font-medium text-amber-500">{fmtINRShort(unassignedFnb)} F&amp;B is from outlets not mapped yet</b>
                {can(me, 'settings') && (
                  <>
                    {' '}(<Link href="/admin/sources" className="text-accent underline">map outlets</Link>)
                  </>
                )}
                .
              </>
            )}
          </p>
          <DetailTable
            title={`Revenue and people by property · ${r.label}`}
            columns={[{ label: 'Property' }, { label: 'Tickets', num: true }, { label: 'Velocity', num: true }, { label: 'F&B', num: true }, { label: 'Retail', num: true }, { label: 'Total', num: true }, { label: 'Leads', num: true }, { label: 'Calls in', num: true }, { label: 'Missed', num: true }, { label: 'Staff', num: true }, { label: 'Attendance', num: true }]}
            rows={PROPS.map((p) => {
              const t = sem?.byProperty.find((x) => x.code === p.code)?.sales ?? 0;
              const v = p.code === 'VEL' ? vel : 0;
              const f = fnbByProp.get(p.code) ?? 0;
              const rt = ret?.byProperty.find((x) => x.code === p.code)?.sales ?? 0;
              const zp = z?.byProperty.find((x) => x.code === p.code);
              const g = hr?.byGroup.find((x) => x.code === p.code);
              return [p.name, fmtINRShort(t), fmtINRShort(v), fmtINRShort(f), fmtINRShort(rt), <b key="t">{fmtINRShort(t + v + f + rt)}</b>, fmtInt(zp?.leads ?? 0), fmtInt(zp?.inbound ?? 0), fmtInt(zp?.missed ?? 0), fmtInt(g?.employees ?? 0), g?.employees ? pct(g.rate) : '–'];
            })}
            note={unassignedFnb > 0 ? `${fmtINRShort(unassignedFnb)} of F&B comes from outlets not mapped to a property yet.` : undefined}
          />
        </Card>
      </div>

      {/* ROW 4: details */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Lead sources" sources={['zoho']}>
          <HBars rows={(z?.leadsBySource ?? []).map((s) => ({ label: s.source || 'Unknown', value: s.leads }))} format={fmtInt} limit={6} />
        </Card>
        <Card title="F&B payment mix" sources={['petpooja']}>
          <HBars rows={(fnb?.byPayment ?? []).map((p) => ({ label: p.label, value: p.sales }))} format={fmtINRShort} color="linear-gradient(90deg,#3ecf8e,#6ea8fe)" limit={6} />
        </Card>
        <Card title="Attendance by area" sources={['greythr']}>
          <ul className="space-y-3 text-[13px]">
            {(hr?.byGroup ?? [])
              .filter((g) => g.employees)
              .map((g) => (
                <li key={g.code}>
                  <div className="flex justify-between">
                    <span className="truncate">{g.name.split(' (')[0]}</span>
                    <span className="tabular-nums text-muted">
                      {pct(g.rate)} · {g.employees}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <Meter value={g.rate} color={g.rate >= 0.65 ? '#3ecf8e' : '#facc15'} />
                  </div>
                </li>
              ))}
          </ul>
          <p className="mt-3 text-xs text-muted">
            {fmtInt(hr?.kpis.activeEmployees ?? 0)} staff · {fmtInt(hr?.kpis.lateIns ?? 0)} late ins · till {fmtDay(hrTo)}
          </p>
          <DetailTable
            title={`By area · ${fmtDay(hrFrom)} – ${fmtDay(hrTo)}`}
            columns={[{ label: 'Area' }, { label: 'Staff', num: true }, { label: 'Present (days)', num: true }, { label: 'Absent', num: true }, { label: 'Leave', num: true }, { label: 'Late ins', num: true }, { label: 'Attendance', num: true }]}
            rows={(hr?.byGroup ?? []).filter((g) => g.employees).map((g) => [g.name, fmtInt(g.employees), fmtInt(g.present), fmtInt(g.absent), fmtInt(g.leave), fmtInt(g.late), pct(g.rate)])}
            note="Attendance = present days ÷ (present + absent + leave). Weekly offs are left out."
          />
          <DetailTable
            title="By shift"
            columns={[{ label: 'Shift' }, { label: 'Area' }, { label: 'Staff', num: true }, { label: 'Absent', num: true }, { label: 'Late ins', num: true }, { label: 'Usual in-time', num: true }, { label: 'Attendance', num: true }]}
            rows={(hr?.byShift ?? []).map((x) => [x.shift, PROP_NAME[x.group] ?? x.group, fmtInt(x.employees), fmtInt(x.absent), fmtInt(x.late), x.avgInTime ?? '–', pct(x.rate)])}
          />
        </Card>
        <Card title="Uploads" sources={['tally', 'tm']}>
          <ul className="space-y-3 text-[13px]">
            {[
              ['Tally (accounts)', tally?.[0], '/tally'],
              ['Thought Metrics (feedback)', feedback?.[0], '/feedback'],
            ].map(([label, row, href]) => {
              const u = row as UploadRow | undefined;
              return (
                <li key={label as string} className="rounded-2xl border border-line bg-subtle px-4 py-3">
                  <div className="text-xs text-muted">{label as string}</div>
                  <div className="mt-1">{u ? `${fmtDateTime(u.uploadedAt)} · ${u.uploadedBy.name}` : 'Awaiting first upload'}</div>
                  <Link href={href as string} className="mt-1 inline-block text-xs text-accent">
                    Open →
                  </Link>
                </li>
              );
            })}
          </ul>
          <DetailTable
            title="Recent uploads"
            columns={[{ label: 'Type' }, { label: 'File' }, { label: 'Uploaded by' }, { label: 'When', num: true }]}
            rows={[...(tally ?? []).slice(0, 8).map((u) => ['Tally', u.fileName, u.uploadedBy.name, fmtDateTime(u.uploadedAt)]), ...(feedback ?? []).slice(0, 8).map((u) => ['Feedback', u.fileName, u.uploadedBy.name, fmtDateTime(u.uploadedAt)])]}
          />
        </Card>
      </div>

      {/* ROW 5: Google reviews */}
      {gbp && (
        <Card title="Google Reviews" sources={['gbp']} right={<RoundLink href="/reviews" title="Open Google Reviews"><ArrowUpRight /></RoundLink>}>
          {gbp.connected ? (
            <div className="grid gap-4 sm:grid-cols-4">
              <Tile label="Google rating (all time)" value={gbp.overall.rating == null ? '–' : `${gbp.overall.rating.toFixed(1)} ★`} />
              <Tile label={`New reviews · ${r.label}`} value={fmtInt(gbp.kpis.reviews)} />
              <Tile label="Rating of new reviews" value={gbp.kpis.rating == null ? '–' : `${gbp.kpis.rating.toFixed(1)} ★`} />
              <Tile label="Unanswered (90 days)" value={fmtInt(gbp.overall.unanswered90d)} />
            </div>
          ) : null}
          {gbp.connected ? (
            <>
              <DetailTable
                title="Each Business Profile"
                columns={[{ label: 'Profile' }, { label: 'Rating', num: true }, { label: 'All reviews', num: true }, { label: `New · ${r.label}`, num: true }, { label: 'Rating of new', num: true }, { label: 'Unanswered (90 d)', num: true }, { label: 'Last review', num: true }]}
                rows={(gbp.locations ?? []).map((l) => [l.title, l.rating == null ? '–' : `${l.rating.toFixed(1)} ★`, fmtInt(l.total), fmtInt(l.new), l.newRating == null ? '–' : `${l.newRating.toFixed(1)} ★`, fmtInt(l.unanswered), l.lastReview ? fmtDateTime(l.lastReview) : '–'])}
              />
              <DetailTable
                title={`Stars of new reviews · ${r.label}`}
                columns={[{ label: 'Stars' }, { label: 'Reviews', num: true }, { label: 'Share', num: true }]}
                rows={[...(gbp.stars ?? [])].sort((a, b) => b.stars - a.stars).map((x) => ['★'.repeat(x.stars), fmtInt(x.count), gbp.kpis.reviews ? `${((x.count / gbp.kpis.reviews) * 100).toFixed(1)}%` : '–'])}
                note={gbp.previous ? `Previous period: ${fmtInt(gbp.previous.reviews)} new reviews${gbp.previous.rating != null ? `, averaging ${gbp.previous.rating.toFixed(1)} ★` : ''}.` : undefined}
              />
              <DetailTable
                title="Latest reviews"
                columns={[{ label: 'Stars' }, { label: 'Profile' }, { label: 'When' }, { label: 'Review' }, { label: 'Replied' }]}
                rows={(gbp.recent ?? []).slice(0, 15).map((v) => [<span key="s" className={v.stars <= 2 ? 'text-rose-500' : 'text-amber-500'}>{'★'.repeat(v.stars)}</span>, v.location, fmtDateTime(v.at), <span key="c" className="text-muted">{v.comment ? (v.comment.length > 160 ? `${v.comment.slice(0, 157)}…` : v.comment) : '(no text)'}</span>, v.reply ? 'Yes' : <span key="r" className="text-rose-500">No</span>])}
                note="Reviewer names and photos are not stored."
              />
            </>
          ) : (
            <p className="text-sm text-muted">API access approved. {can(me, 'settings') ? <Link href="/reviews" className="underline">Connect Google</Link> : 'Waiting for the owner to connect Google'} to start loading reviews.</p>
          )}
        </Card>
      )}

      <p className="pb-2 text-center text-[11.5px] text-muted">
        Updated: Velocity {fmtDateTime(fs?.lastSyncedAt ?? null)} · Tickets {fmtDateTime(sem?.lastSyncedAt ?? null)} · Retail {fmtDateTime(ret?.lastSyncedAt ?? null)} · F&amp;B {fmtDateTime(fnb?.lastSyncedAt ?? null)} · Zoho {fmtDateTime(z?.lastSyncedAt ?? null)} · greytHR {fmtDateTime(hr?.lastSyncedAt ?? null)} · IST
      </p>
    </main>
  );
}
