'use client';

import { useActionState, useState } from 'react';
import { ActionResult, createUser, deleteRole, mapOutlet, reset2fa, resetPassword, saveRole, updateUser } from './actions';

export const input = 'w-full rounded-xl border border-line bg-background px-3 py-2 text-sm outline-none focus:border-accent';
export const btn = 'rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background hover:opacity-90 disabled:opacity-50';
export const btn2 = 'rounded-full border border-line px-3 py-1.5 text-xs hover:bg-subtle disabled:opacity-50';

export function Note({ s }: { s: ActionResult }) {
  if (!s) return null;
  return (
    <div className={`mt-2 rounded-xl px-3 py-2 text-xs ${s.ok ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
      {s.message}
      {s.password && (
        <div className="mt-1">
          Password: <code className="select-all rounded bg-card px-1.5 py-0.5 font-mono text-sm text-foreground">{s.password}</code>
          <div className="mt-1 opacity-80">Copy it now and share it privately — it will not be shown again.</div>
        </div>
      )}
    </div>
  );
}

export type RoleOpt = { code: string; name: string };

export function AddUserForm({ roles }: { roles: RoleOpt[] }) {
  const [state, action, pending] = useActionState(createUser, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <input name="name" placeholder="Full name" required className={input} />
      <input name="email" type="email" placeholder="Email (login)" required className={input} />
      <select name="role" required className={input} defaultValue="">
        <option value="" disabled>
          Role…
        </option>
        {roles.map((r) => (
          <option key={r.code} value={r.code}>
            {r.name}
          </option>
        ))}
      </select>
      <input name="password" type="text" placeholder="Password (blank = generate)" minLength={10} className={input} />
      <button disabled={pending} className={btn}>
        {pending ? 'Adding…' : 'Add user'}
      </button>
      <div className="sm:col-span-2 lg:col-span-5">
        <Note s={state} />
      </div>
    </form>
  );
}

export function UserRowActions({ id, role, active, twoStep, roles, self, locked }: { id: number; role: string; active: boolean; twoStep: boolean; roles: RoleOpt[]; self: boolean; locked: boolean }) {
  const [s1, saveAct, p1] = useActionState(updateUser, null);
  const [s2, resetAct, p2] = useActionState(resetPassword, null);
  const [s3, tfaAct, p3] = useActionState(reset2fa, null);
  if (locked) return <span className="text-xs text-muted">Only the owner can change this account</span>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <form action={saveAct} className="flex items-center gap-1">
          <input type="hidden" name="id" value={id} />
          <select name="role" defaultValue={role} className="rounded-full border border-line bg-background px-3 py-1.5 text-xs">
            {roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
          <button disabled={p1} className={btn2}>
            Save role
          </button>
        </form>
        {!self && (
          <form action={saveAct}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={active ? 'false' : 'true'} />
            <button disabled={p1} className={btn2}>
              {active ? 'Deactivate' : 'Activate'}
            </button>
          </form>
        )}
        <form action={resetAct}>
          <input type="hidden" name="id" value={id} />
          <button disabled={p2} className={btn2}>
            Reset password
          </button>
        </form>
        {twoStep && !self && (
          <form action={tfaAct}>
            <input type="hidden" name="id" value={id} />
            <button disabled={p3} title="For someone who lost their phone" className={btn2}>
              Remove two-step login
            </button>
          </form>
        )}
      </div>
      <Note s={s1} />
      <Note s={s2} />
      <Note s={s3} />
    </div>
  );
}

export type Perm = { key: string; label: string; group: string };

export function RoleForm({ role, perms, readOnly }: { role?: { code: string; name: string; description: string | null; permissions: string[]; users: number }; perms: Perm[]; readOnly?: boolean }) {
  const [state, action, pending] = useActionState(saveRole, null);
  const [delState, delAction, delPending] = useActionState(deleteRole, null);
  const [sel, setSel] = useState<string[]>(role?.permissions ?? []);
  const groups = [...new Set(perms.map((p) => p.group))];
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  return (
    <div>
      <form action={action} className="space-y-3">
        <input type="hidden" name="code" value={role?.code ?? ''} />
        <div className="grid gap-2 sm:grid-cols-2">
          <input name="name" defaultValue={role?.name} placeholder="Role name (e.g. Ice Rink Manager)" required disabled={readOnly} className={input} />
          <input name="description" defaultValue={role?.description ?? ''} placeholder="Short description" disabled={readOnly} className={input} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {groups.map((g) => (
            <fieldset key={g} className="rounded-xl border border-line p-3">
              <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">{g}</legend>
              {perms
                .filter((p) => p.group === g)
                .map((p) => (
                  <label key={p.key} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                    <input type="checkbox" name="perm" value={p.key} checked={readOnly || sel.includes(p.key)} disabled={readOnly} onChange={() => toggle(p.key)} className="mt-0.5 accent-[var(--accent)]" />
                    {p.label}
                  </label>
                ))}
            </fieldset>
          ))}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={pending} className={btn}>
              {pending ? 'Saving…' : role ? 'Save role' : 'Create role'}
            </button>
            <button type="button" className={btn2} onClick={() => setSel(perms.map((p) => p.key))}>
              Select all
            </button>
            <button type="button" className={btn2} onClick={() => setSel([])}>
              Clear
            </button>
          </div>
        )}
      </form>
      {role && !readOnly && (
        <form action={delAction} className="mt-2">
          <input type="hidden" name="code" value={role.code} />
          <button disabled={delPending || role.users > 0} title={role.users ? 'Move its users to another role first' : ''} className="text-xs text-rose-600 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline">
            Delete role{role.users ? ` (has ${role.users} user${role.users > 1 ? 's' : ''})` : ''}
          </button>
        </form>
      )}
      <Note s={state} />
      <Note s={delState} />
    </div>
  );
}

export function OutletMapForm({ restId, propertyCode, properties }: { restId: string; propertyCode: string | null; properties: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState(mapOutlet, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="restId" value={restId} />
      <select name="propertyCode" defaultValue={propertyCode ?? ''} className="rounded-full border border-line bg-background px-3 py-1.5 text-sm">
        <option value="">Not mapped</option>
        {properties.map((p) => (
          <option key={p.code} value={p.code}>
            {p.name}
          </option>
        ))}
      </select>
      <button disabled={pending} className={btn2}>
        Save
      </button>
      {state && <span className={`text-xs ${state.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{state.message}</span>}
    </form>
  );
}
