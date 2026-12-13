import { apiGet } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { Card, SourceKey, SourceTag } from '@/components/ui';
import { OutletMapForm } from '../forms';

type Outlet = { restId: string; petpoojaId: string; name: string; propertyCode: string | null; active: boolean };
type Health = { sources: { code: string; name: string; status: string }[] };

const PROPERTIES = [
  { code: 'WW', name: 'VGP Wonder World' },
  { code: 'IR', name: 'VGP Wonder Ice Rink' },
  { code: 'VEL', name: 'Velocity' },
  { code: 'FLY', name: 'VGP Fly Dining' },
  { code: 'OUT', name: 'Roadside outlets (outside VGP)' },
];
const INFO: Record<string, { tag: SourceKey; how: string }> = {
  funsquare: { tag: 'funsquare', how: 'API · every 15 minutes' },
  petpooja: { tag: 'petpooja', how: 'Get Orders API · every 30 minutes, re-checked nightly' },
  zoho: { tag: 'zoho', how: 'API · every 15 minutes' },
  greythr: { tag: 'greythr', how: 'API · hourly + nightly' },
  tally: { tag: 'tally', how: 'Tally register Excel upload by the accounts team' },
  thoughtmetrics: { tag: 'tm', how: 'Excel / PDF upload by the feedback team' },
  semnox: { tag: 'semnox', how: 'Tixera web reports · hourly (Ice Rink; Wonder World awaiting report access)' },
  petpooja_retail: { tag: 'retail', how: 'Petpooja Invoice sales register · hourly' },
  gbp: { tag: 'gbp', how: 'Business Profile API · hourly (connect on the Google Reviews page)' },
};
const STATUS: Record<string, string> = { live: 'Live', access_confirmed: 'Upload', pending: 'Awaiting' };

export default async function SourcesPage() {
  await requirePerm('settings');
  const [outlets, health] = await Promise.all([apiGet<Outlet[]>('/petpooja/outlets'), apiGet<Health>('/health')]);
  const unmapped = (outlets ?? []).filter((o) => !o.propertyCode).length;

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="px-1">
        <h1 className="sr-only">Data Sources</h1>
        <p className="text-sm text-muted">Connection status of each system, and settings that decide how data is grouped by property.</p>
      </div>

      <Card title="Petpooja F&B outlets → property" sources={['petpooja']} right={unmapped ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">{unmapped} not mapped</span> : null}>
        <p className="mb-3 text-sm text-muted">Choose which property each outlet belongs to. This decides the property split on the Overview and the F&amp;B page (past data included).</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Outlet</th>
                <th className="px-3 font-semibold">Petpooja ID</th>
                <th className="pl-3 font-semibold">Property</th>
              </tr>
            </thead>
            <tbody>
              {(outlets ?? []).map((o) => (
                <tr key={o.restId} className="border-b border-line/60 last:border-0">
                  <td className="py-2.5 pr-3 font-medium">{o.name}</td>
                  <td className="px-3 text-muted tabular-nums">{o.petpoojaId}</td>
                  <td className="py-2.5 pl-3">
                    <OutletMapForm restId={o.restId} propertyCode={o.propertyCode} properties={PROPERTIES} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Connections">
        <ul className="divide-y divide-line text-sm">
          {(health?.sources ?? []).map((s) => (
            <li key={s.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="flex items-center gap-2">
                {INFO[s.code] && <SourceTag s={INFO[s.code].tag} />}
                {s.name}
              </span>
              <span className="text-xs text-muted">
                {INFO[s.code]?.how} · <b>{STATUS[s.status] ?? s.status}</b>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
