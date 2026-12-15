import { apiGet, fmtDateTime } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { Card } from '@/components/ui';
import { AddUserForm, UserRowActions } from '../forms';

type User = { id: number; email: string; name: string; role: string; active: boolean; lastLoginAt: string | null; totpEnabled: boolean; roleRef: { name: string } };
type Role = { code: string; name: string; permissions: string[] };

export default async function UsersPage() {
  const me = await requirePerm('users');
  const [users, roles] = await Promise.all([apiGet<User[]>('/admin/users'), apiGet<Role[]>('/admin/roles')]);
  // Only the owner can hand out the owner role; others can only give roles within their own access.
  const assignable = (roles ?? []).filter((r) => me.isOwner || (r.code !== 'owner' && r.permissions.every((p) => me.permissions.includes(p))));

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="px-1">
        <h1 className="sr-only">Users</h1>
        <p className="text-sm text-muted">Who can log in, and which role each person has. What a role can see is set under Roles &amp; Access.</p>
      </div>

      <Card title="Add a user">
        <AddUserForm roles={assignable} />
      </Card>

      <Card title={`All users (${users?.length ?? 0})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Name</th>
                <th className="px-3 font-semibold">Role</th>
                <th className="px-3 font-semibold">Status</th>
                <th className="px-3 font-semibold">Last login</th>
                <th className="pl-3 font-semibold">Change</th>
              </tr>
            </thead>
            <tbody>
              {(users ?? []).map((u) => (
                <tr key={u.id} className="border-b border-line/60 align-top last:border-0">
                  <td className="py-3 pr-3">
                    <div className="font-medium">
                      {u.name} {u.id === me.id && <span className="text-xs text-muted">(you)</span>}
                    </div>
                    <div className="text-xs text-muted">{u.email}</div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${u.role === 'owner' ? 'bg-accent/15 text-accent' : 'bg-subtle'}`}>{u.roleRef.name}</span>
                  </td>
                  <td className="px-3 py-3">
                    {u.active ? <span className="text-xs font-semibold text-emerald-600">Active</span> : <span className="text-xs font-semibold text-rose-600">Disabled</span>}
                    <div className="whitespace-nowrap text-xs text-muted">{u.totpEnabled ? 'Two-step login on' : 'Password only'}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-muted">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'never'}</td>
                  <td className="py-3 pl-3">
                    <UserRowActions id={u.id} role={u.role} active={u.active} twoStep={u.totpEnabled} roles={assignable} self={u.id === me.id} locked={u.role === 'owner' && !me.isOwner} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </main>
  );
}
