import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiGet, can, fmtDateTime, fmtINRShort, fmtInt, getMe, pctChange } from '@/lib/api';
import { addDays, istToday, RANGES, resolveRange } from '@/lib/dates';
import { Area, Awaiting, Card, Delta, Donut, Funnel, HBars, Kpi, Meter, MiniBars, RangeTabs } from '@/components/ui';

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
  byGroup: { code: string; name: string; employees: number; rate: number }[];
  daily: { date: string; present: number; absent: number; leave: number }[];
};
type Mix = { label: string; sales: number; bills: number };
type Fnb = {
  lastSyncedAt: string | null;
  kpis: { sales: number; bills: number; avgBill: number; cancelled: number };
  previous: { sales: number; bills: number };
  daily: { date: string; sales: number }[];
  byOutlet: { restId: string; name: string; propertyCode: string | null; sales: number; bills: number }[];
  byProperty: { code: string; sales: number; bills: number }[];
  byPayment: Mix[];
  byOrderType: Mix[];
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
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const STATUS: Record<string, [string, string]> = {
  live: ['Live', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'],
  access_confirmed: ['Upload', 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300'],
  pending: ['Awaiting', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
};

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const me = await getMe();
  if (!can(me, 'overview')) {
    // Users without the overview go to the first page they can open.
    const first = [['fnb', '/fnb'], ['velocity', '/velocity'], ['crm', '/crm'], ['hr', '/hr'], ['tally.view', '/tally'], ['tally.upload', '/tally'], ['feedback.view', '/feedback'], ['feedback.upload', '/feedback'], ['users', '/admin/users']].find(([p]) => can(me, p));
    redirect(first ? first[1] : '/no-access');
  }

  const r = resolveRange((await searchParams).range);
  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
  const prevTo = addDays(r.from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const yesterday = addDays(istToday(), -1);
  const hrTo = r.to > yesterday ? yesterday : r.to;
  const hrFrom = r.from > hrTo ? hrTo : r.from;

  const [fs, fsPrev, z, zPrev, hr, fnb, tally, feedback, health] = await Promise.all([
    apiGet<Fs>(`/funsquare/summary?from=${r.from}&to=${r.to}`),
    apiGet<Fs>(`/funsquare/summary?from=${prevFrom}&to=${prevTo}`),
    apiGet<Zoho>(`/zoho/summary?from=${r.from}&to=${r.to}`),
    apiGet<Zoho>(`/zoho/summary?from=${prevFrom}&to=${prevTo}`),
    apiGet<Hr>(`/greythr/summary?from=${hrFrom}&to=${hrTo}`),
    apiGet<Fnb>(`/petpooja/summary?from=${r.from}&to=${r.to}`),
    apiGet<UploadRow[]>('/uploads/tally'),
    apiGet<UploadRow[]>('/uploads/thoughtmetrics'),
    apiGet<Health>('/health'),
  ]);

  const vel = fs?.kpis.grandTotal ?? 0;
  const fnbSales = fnb?.kpis.sales ?? 0;
  const total = vel + fnbSales;
  const totalPrev = (fsPrev?.kpis.grandTotal ?? 0) + (fnb?.previous.sales ?? 0);

  // combined daily revenue for the sparkline
  const dayMap = new Map<string, number>();
  for (const d of fs?.daily ?? []) dayMap.set(d.date, (dayMap.get(d.date) ?? 0) + d.grandTotal);
  for (const d of fnb?.daily ?? []) dayMap.set(d.date, (dayMap.get(d.date) ?? 0) + d.sales);
  const revDaily = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);

  const conv = z && z.kpis.leads ? z.kpis.ticketPurchased / z.kpis.leads : 0;
  const convPrev = zPrev && zPrev.kpis.leads ? zPrev.kpis.ticketPurchased / zPrev.kpis.leads : 0;
  const attDaily = (hr?.daily ?? []).map((d) => (d.present + d.absent + d.leave ? d.present / (d.present + d.absent + d.leave) : 0));

  const fnbByProp = new Map((fnb?.byProperty ?? []).map((p) => [p.code, p.sales]));
  const unassignedFnb = fnbByProp.get('UNASSIGNED') ?? 0;
  const hour = Number(new Date(Date.now() + 330 * 60_000).toISOString().slice(11, 13));

  return (
    <main className="space-y-4 p-4 lg:p-0 lg:pr-0">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-4">
        <div>
          <h1 className="text-xl font-semibold">
            Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {me!.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-muted">
            {r.label}: {new Date(`${r.from}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}
            {r.from !== r.to && ` – ${new Date(`${r.to}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`} · compared with the previous {days} day{days > 1 ? 's' : ''} · IST
          </p>
        </div>
        <RangeTabs ranges={RANGES} current={r.key} base="/" />
      </div>

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <div className="sm:col-span-2">
          <Kpi title="Total Revenue" live value={fmtINRShort(total)} sub={<Delta value={pctChange(total, totalPrev)} />} sources={['funsquare', 'petpooja']}>
            <Area id="rev" values={revDaily} />
          </Kpi>
        </div>
        <Kpi title="Velocity Arcade" href="/velocity" value={fmtINRShort(vel)} sub={<Delta value={pctChange(vel, fsPrev?.kpis.grandTotal ?? 0)} />} sources={['funsquare']}>
          <MiniBars values={(fs?.daily ?? []).map((d) => d.grandTotal)} color="#8b7cf6" />
        </Kpi>
        <Kpi title="Food & Beverage" href="/fnb" value={fmtINRShort(fnbSales)} sub={<Delta value={pctChange(fnbSales, fnb?.previous.sales ?? 0)} />} sources={['petpooja']}>
          <Area id="fnb" values={(fnb?.daily ?? []).map((d) => d.sales)} color="#3dd6b0" />
        </Kpi>
        <Kpi title="Leads" href="/crm" value={fmtInt(z?.kpis.leads ?? 0)} sub={<span className="text-xs text-muted">{pct(conv)} bought tickets <Delta value={conv - convPrev} points suffix="" /></span>} sources={['zoho']}>
          <MiniBars values={(z?.daily ?? []).map((d) => d.leads)} color="#4fa3f7" />
        </Kpi>
        <Kpi title="Staff Attendance" href="/hr" value={pct(hr?.kpis.attendanceRate ?? 0)} sub={<span className="text-xs text-muted">{fmtInt(hr?.kpis.activeEmployees ?? 0)} staff · {fmtInt(hr?.kpis.lateIns ?? 0)} late ins</span>} sources={['greythr']}>
          <MiniBars values={attDaily} color="#6ee7c8" />
        </Kpi>
      </div>

      {/* Revenue mix / funnel / sources */}
      <div className="grid gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-4" title="Revenue by Business" sources={['funsquare', 'petpooja']}>
          <Donut
            center={fmtINRShort(total)}
            centerSub="connected revenue"
            format={fmtINRShort}
            items={[
              { label: 'Velocity Arcade', value: vel },
              { label: 'Food & Beverage', value: fnbSales },
              { label: 'Tickets & Rides', value: 0, pending: 'Semnox – awaiting access' },
              { label: 'Retail', value: 0, pending: 'Petpooja Retail – awaiting access' },
            ]}
          />
        </Card>

        <Card className="xl:col-span-5" title="Lead → Ticket Funnel" sources={['zoho']} right={<Link href="/crm" className="text-xs text-accent hover:underline">Details →</Link>}>
          <Funnel
            steps={[
              { label: 'New leads', value: z?.kpis.leads ?? 0 },
              { label: 'Followed up', value: Math.max(0, (z?.kpis.leads ?? 0) - (z?.kpis.newUntouched ?? 0)) },
              { label: 'Interested', value: (z?.kpis.interested ?? 0) + (z?.kpis.ticketPurchased ?? 0) },
              { label: 'Bought tickets', value: z?.kpis.ticketPurchased ?? 0 },
            ]}
          />
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
            <div>
              <div className="text-muted">Calls answered</div>
              <b className="text-sm tabular-nums">{fmtInt(z?.kpis.inbound ?? 0)}</b>
            </div>
            <div>
              <div className="text-muted">Calls missed</div>
              <b className={`text-sm tabular-nums ${(z?.kpis.missedRate ?? 0) >= 0.3 ? 'text-rose-600 dark:text-rose-400' : ''}`}>
                {fmtInt(z?.kpis.missed ?? 0)} · {pct(z?.kpis.missedRate ?? 0)}
              </b>
            </div>
            <div>
              <div className="text-muted">Outgoing calls</div>
              <b className="text-sm tabular-nums">{fmtInt(z?.kpis.outbound ?? 0)}</b>
            </div>
          </div>
        </Card>

        <Card className="xl:col-span-3" title="Data Sources">
          <ul className="space-y-1.5 text-sm">
            {(health?.sources ?? []).map((s) => {
              const [label, cls] = STATUS[s.status] ?? STATUS.pending;
              return (
                <li key={s.code} className="flex items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-1.5">
                  <span className="truncate">{s.name.split(' (')[0]}</span>
                  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>{label}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {/* detail row */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Lead Sources" sources={['zoho']}>
          <HBars rows={(z?.leadsBySource ?? []).map((s) => ({ label: s.source || 'Unknown', value: s.leads }))} format={fmtInt} limit={6} />
        </Card>
        <Card title="F&B Outlets" sources={['petpooja']} right={<Link href="/fnb" className="text-xs text-accent hover:underline">Details →</Link>}>
          <HBars rows={(fnb?.byOutlet ?? []).map((o) => ({ label: o.name, value: o.sales }))} format={fmtINRShort} color="linear-gradient(90deg,#f97316,#fdba74)" limit={6} />
        </Card>
        <Card title="F&B Payment Mix" sources={['petpooja']}>
          <HBars rows={(fnb?.byPayment ?? []).map((p) => ({ label: p.label, value: p.sales }))} format={fmtINRShort} color="linear-gradient(90deg,#3dd6b0,#4fa3f7)" limit={6} />
        </Card>
        <Card title="Attendance by Area" sources={['greythr']}>
          <ul className="space-y-2.5 text-sm">
            {(hr?.byGroup ?? []).filter((g) => g.employees).map((g) => (
              <li key={g.code}>
                <div className="flex justify-between">
                  <span className="truncate">{g.name.split(' (')[0]}</span>
                  <b className="tabular-nums">{pct(g.rate)}</b>
                </div>
                <div className="mt-1">
                  <Meter value={g.rate} color={g.rate >= 0.9 ? '#22c55e' : '#f59e0b'} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* property table */}
      <Card title="Property Performance" right={<span className="text-xs text-muted">{r.label}</span>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Property</th>
                <th className="px-3 font-semibold">Velocity</th>
                <th className="px-3 font-semibold">F&B sales</th>
                <th className="px-3 font-semibold">Revenue (connected)</th>
                <th className="px-3 font-semibold">Leads</th>
                <th className="px-3 font-semibold">Missed calls</th>
                <th className="px-3 font-semibold">Attendance</th>
              </tr>
            </thead>
            <tbody>
              {PROPS.map((p) => {
                const v = p.code === 'VEL' ? vel : 0;
                const f = fnbByProp.get(p.code) ?? 0;
                const zp = z?.byProperty.find((x) => x.code === p.code);
                const missRate = zp && zp.inbound + zp.missed ? zp.missed / (zp.inbound + zp.missed) : 0;
                const g = hr?.byGroup.find((x) => x.code === p.code);
                return (
                  <tr key={p.code} className="border-b border-line/60 last:border-0">
                    <td className="py-3 pr-3 font-semibold">{p.name}</td>
                    <td className="px-3 tabular-nums">{p.code === 'VEL' ? fmtINRShort(v) : <span className="text-muted">–</span>}</td>
                    <td className="px-3 tabular-nums">{f ? fmtINRShort(f) : <span className="text-muted">–</span>}</td>
                    <td className="px-3 font-semibold tabular-nums">{v + f ? fmtINRShort(v + f) : <span className="font-normal text-muted">–</span>}</td>
                    <td className="px-3 tabular-nums">{fmtInt(zp?.leads ?? 0)}</td>
                    <td className="px-3">
                      {zp && zp.inbound + zp.missed ? (
                        <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${missRate >= 0.3 ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : missRate >= 0.2 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'}`}>{pct(missRate)}</span>
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </td>
                    <td className="px-3">
                      {g?.employees ? (
                        <div className="flex items-center gap-2">
                          <div className="w-20">
                            <Meter value={g.rate} />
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
        <p className="mt-3 text-xs text-muted">
          Velocity = FunSquare collections · F&B = Petpooja outlets mapped to each property
          {unassignedFnb > 0 && (
            <>
              {' '}· <b className="text-amber-700 dark:text-amber-400">{fmtINRShort(unassignedFnb)} F&B sales are from outlets not yet mapped to a property</b>
              {can(me, 'settings') && (
                <>
                  {' '}(<Link href="/admin/sources" className="text-accent underline">map outlets</Link>)
                </>
              )}
            </>
          )}
          {' '}· Ticket revenue will be added when Semnox is connected.
        </p>
      </Card>

      {/* uploads + awaiting sources */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Accounts & Feedback uploads" sources={['tally', 'tm']}>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted">Tally – last upload</dt>
              <dd className="font-semibold">{tally?.[0] ? `${fmtDateTime(tally[0].uploadedAt)} · ${tally[0].uploadedBy.name}` : 'Awaiting first upload'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Thought Metrics – last upload</dt>
              <dd className="font-semibold">{feedback?.[0] ? `${fmtDateTime(feedback[0].uploadedAt)} · ${feedback[0].uploadedBy.name}` : 'Awaiting first upload'}</dd>
            </div>
          </dl>
        </Card>
        <Awaiting title="Tickets & Rides" source="semnox" reason="Connects when Semnox payment and API access are completed." params={['Tickets sold by product', 'Footfall by hour', 'Rides played, card recharges', 'Revenue by counter and payment mode']} />
        <Awaiting title="Retail" source="retail" reason="Waiting for Petpooja Retail API access." params={['Retail sales by outlet', 'Top items and categories', 'Returns, stock and low-stock items']} />
        <Awaiting title="Google Reviews" source="gbp" reason="API application submitted 5 Dec (case 5-0830000042591)." params={['Rating and new reviews per property', 'Unanswered reviews', 'Profile views, calls, directions']} />
      </div>

      <p className="pb-2 text-center text-xs text-muted">
        Updated: Velocity {fmtDateTime(fs?.lastSyncedAt ?? null)} · F&B {fmtDateTime(fnb?.lastSyncedAt ?? null)} · Zoho {fmtDateTime(z?.lastSyncedAt ?? null)} · greytHR {fmtDateTime(hr?.lastSyncedAt ?? null)}
      </p>
    </main>
  );
}
