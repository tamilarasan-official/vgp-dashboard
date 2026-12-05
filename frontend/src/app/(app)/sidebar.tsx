'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

export type NavItem = { href: string; label: string; icon: string; tag?: string; pending?: boolean };
export type NavGroup = { title: string; items: NavItem[] };

export function Sidebar({ groups, user, footer }: { groups: NavGroup[]; user: { name: string; role: string }; footer: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  const nav = (
    <nav className="space-y-4 text-sm">
      {groups.map((g) => (
        <div key={g.title}>
          {g.title && <div className="mb-1 px-3 text-[10.5px] font-bold tracking-widest text-muted/70">{g.title}</div>}
          <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.href}>
                <Link
                  href={i.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 ${active(i.href) ? 'bg-accent/10 font-semibold text-accent' : 'hover:bg-subtle'}`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <span className="w-4 text-center opacity-70">{i.icon}</span>
                    {i.label}
                  </span>
                  {i.pending ? <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">SOON</span> : i.tag ? <span className="text-[10px] text-muted">{i.tag}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  const brand = (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-[conic-gradient(from_200deg,#5b5bf0,#4fa3f7,#3dd6b0,#8b7cf6,#5b5bf0)] text-[11px] font-extrabold text-white">VGP</div>
      <div className="leading-tight">
        <div className="font-bold">VGP Wonder World</div>
        <div className="text-[11px] text-muted">Executive Dashboard</div>
      </div>
    </div>
  );

  const me = (
    <div className="border-t border-line pt-4">
      <div className="flex items-center gap-2.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-bold text-accent">
          {user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
        </div>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-semibold">{user.name}</div>
          <div className="truncate text-xs text-muted">{user.role}</div>
        </div>
      </div>
      <div className="mt-3">{footer}</div>
    </div>
  );

  return (
    <>
      {/* mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-card px-4 py-3 lg:hidden">
        {brand}
        <button onClick={() => setOpen(!open)} className="rounded-lg border border-line px-3 py-1.5 text-sm" aria-label="Menu">
          {open ? '✕' : '☰'}
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-20 overflow-y-auto bg-card px-4 pb-6 pt-20 lg:hidden">
          {nav}
          <div className="mt-6">{me}</div>
        </div>
      )}
      {/* desktop sidebar */}
      <aside className="sticky top-4 hidden h-[calc(100vh-2rem)] w-64 shrink-0 flex-col rounded-2xl border border-line bg-card p-4 lg:flex">
        <div className="mb-5 px-1">{brand}</div>
        <div className="-mx-1 flex-1 overflow-y-auto px-1">{nav}</div>
        <div className="mt-4">{me}</div>
      </aside>
    </>
  );
}
