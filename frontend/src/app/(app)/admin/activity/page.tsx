import { apiGet, fmtDateTime } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { Card, Empty } from '@/components/ui';

type Row = { id: string; at: string; userName: string | null; action: string; detail: string | null; ip: string | null };

export default async function ActivityPage() {
  await requirePerm('users');
  const rows = (await apiGet<Row[]>('/admin/activity')) ?? [];
  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      <p className="px-1 text-sm text-muted">Sign-ins, uploads, exports, and changes to users, access and settings. The latest 200 entries.</p>
      <Card>
        {!rows.length ? <Empty text="Nothing recorded yet" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">{['When', 'Who', 'What', 'Details', 'Address'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 align-top last:border-0">
                    <td className="whitespace-nowrap py-2.5 pr-4 text-muted tabular-nums">{fmtDateTime(r.at)}</td>
                    <td className="whitespace-nowrap pr-4 pt-2.5">{r.userName ?? <span className="text-muted">Unknown</span>}</td>
                    <td className={`whitespace-nowrap pr-4 pt-2.5 ${r.action === 'Sign-in failed' ? 'text-rose-600 dark:text-rose-400' : ''}`}>{r.action}</td>
                    <td className="min-w-48 break-words pr-4 pt-2.5 text-muted">{r.detail ?? ''}</td>
                    <td className="whitespace-nowrap pt-2.5 text-xs text-muted">{r.ip ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  );
}
