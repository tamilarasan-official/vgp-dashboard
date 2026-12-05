import { apiGet } from '@/lib/api';
import { requirePerm } from '@/lib/guard';
import { Card } from '@/components/ui';
import { Perm, RoleForm } from '../forms';

type Role = { code: string; name: string; description: string | null; permissions: string[]; system: boolean; users: number };

export default async function RolesPage() {
  await requirePerm('users');
  const [roles, perms] = await Promise.all([apiGet<Role[]>('/admin/roles'), apiGet<Perm[]>('/admin/permissions')]);

  return (
    <main className="space-y-4 p-4 lg:p-0">
      <div className="rounded-2xl border border-line bg-card px-5 py-4">
        <h1 className="text-xl font-semibold">Roles &amp; Access</h1>
        <p className="text-sm text-muted">
          Create roles and tick the pages each role can open. Changes apply immediately to everyone with that role. The <b>Owner</b> always has full access.
        </p>
      </div>

      <Card title="Create a new role">
        <RoleForm perms={perms ?? []} />
      </Card>

      {(roles ?? []).map((r) => (
        <Card
          key={r.code}
          title={
            <span>
              {r.name} {r.system && <span className="ml-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">TOP ROLE</span>}
            </span>
          }
          right={<span className="text-xs text-muted">{r.users} user{r.users === 1 ? '' : 's'}</span>}
        >
          <RoleForm key={`${r.code}-${r.permissions.join(',')}`} role={r} perms={perms ?? []} readOnly={r.system} />
        </Card>
      ))}
    </main>
  );
}
