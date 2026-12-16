'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';

export type NavItem = { href: string; label: string; icon: IconName; tag?: string; pending?: boolean };
export type NavGroup = { title: string; items: NavItem[] };

/* Line icons for the rail (24x24, stroke). */
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  ticket: 'M3 8a2 2 0 0 0 0 4v5h18v-5a2 2 0 0 1 0-4V5H3zM14 5v2m0 3v2m0 3v2',
  arcade: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm3 11 3-4 3 2 4-5',
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 8h3',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  ledger: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  people: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  key: 'M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 11h10M18 11v3M15 11v2',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  logout: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  chevron: 'm6 9 6 6 6-6',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8M10 20.5a2.2 2.2 0 0 0 4 0',
  bulb: 'M9 18h6M10 21h4M8 14.5A6 6 0 1 1 16 14.5c-.7.7-1 1.500-1 2.500H9c0-1-.3-1.800-1-2.500z',
  sparkle: 'M12 3c.5 4.5 2 6.5 6.5 7.5-4.5 1-6 3-6.5 7.5-.5-4.5-2-6.5-6.5-7.5C10 9.5 11.5 7.5 12 3zM19 15c.2 1.6.8 2.3 2.4 2.6-1.6.3-2.2 1-2.4 2.6-.2-1.6-.8-2.3-2.4-2.6 1.6-.3 2.2-1 2.4-2.6z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  panel: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Official VGP Wonder World logo (public/vgp-logo.png, 300x200, transparent). */
export function Logo({ className = 'w-14' }: { className?: string }) {
  return <Image src="/vgp-logo.png" alt="VGP Wonder World" width={300} height={200} priority className={`h-auto shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] ${className}`} />;
}

export function Sidebar({ groups, admin, user, expanded: initialExpanded }: { groups: NavGroup[]; admin: NavItem[]; user: { name: string; role: string }; expanded: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(initialExpanded);
  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    document.cookie = `vgp_sidebar=${next ? 'open' : 'closed'}; path=/; max-age=31536000; samesite=lax`;
  };
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  return (
    <>
      {/* mobile top bar + drawer */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <Logo className="w-12" />
          <div className="leading-tight">
            <div className="font-semibold">VGP Wonder World</div>
            <div className="text-[11px] text-muted">Executive Dashboard</div>
          </div>
        </div>
        <button onClick={() => setOpen(!open)} className="grid h-10 w-10 place-items-center rounded-full border border-line bg-card" aria-label="Menu">
          <Icon name={open ? 'close' : 'menu'} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-20 overflow-y-auto bg-background px-4 pb-8 pt-20 lg:hidden">
          <nav className="space-y-5">
            {groups.map((g) => (
              <div key={g.title}>
                {g.title && <div className="mb-1.5 px-3 text-[10.5px] font-semibold tracking-widest text-muted">{g.title}</div>}
                <ul className="space-y-1">
                  {g.items.map((i) => (
                    <li key={i.href}>
                      <Link href={i.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm ${active(i.href) ? 'bg-foreground font-semibold text-background' : 'hover:bg-subtle'}`}>
                        <Icon name={i.icon} />
                        {i.label}
                        {i.pending && <span className="ml-auto rounded-md bg-orange-500/15 px-1.5 text-[9px] font-bold text-orange-400">SOON</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="border-t border-line pt-4 text-sm">
              <div className="px-3 font-semibold">{user.name}</div>
              <div className="px-3 text-xs text-muted">{user.role}</div>
              {admin.length > 0 && (
                <ul className="mt-3 space-y-1">
                  {admin.map((i) => (
                    <li key={i.href}>
                      <Link href={i.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${active(i.href) ? 'bg-foreground font-semibold text-background' : 'hover:bg-subtle'}`}>
                        <Icon name={i.icon} />
                        {i.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/account" onClick={() => setOpen(false)} className={`mt-1 flex items-center gap-3 rounded-2xl px-3 py-2.5 ${active('/account') ? 'bg-foreground font-semibold text-background' : 'hover:bg-subtle'}`}>
                <Icon name="user" /> My account
              </Link>
              <div className="mt-3 px-3">
                <ThemeToggle />
              </div>
              <a href="/logout" className="mt-3 flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-subtle">
                <Icon name="logout" /> Sign out
              </a>
            </div>
          </nav>
        </div>
      )}

      {/* desktop rail: collapsed = icons only, expanded = icons + labels */}
      <aside className={`surface sticky top-4 hidden h-[calc(100vh-2rem)] shrink-0 flex-col rounded-[30px] border border-line py-4 transition-[width] duration-200 lg:flex ${expanded ? 'w-[236px] px-3' : 'w-[76px] items-center'}`}>
        <Link href="/" title="VGP Wonder World · Executive Dashboard" className={`flex items-center gap-2.5 ${expanded ? 'px-1.5' : 'px-1.5'}`}>
          <Logo className={expanded ? 'w-[48px]' : 'w-[56px]'} />
          {expanded && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold">VGP Wonder World</span>
              <span className="block truncate text-[11px] text-muted">Executive Dashboard</span>
            </span>
          )}
        </Link>
        <nav className={`no-scrollbar mt-6 flex w-full flex-1 flex-col gap-1 overflow-y-auto ${expanded ? '' : 'items-center'}`}>
          {groups.map((g, gi) => (
            <div key={g.title || gi} className={`flex w-full flex-col gap-1 ${expanded ? '' : 'items-center'}`}>
              {gi > 0 && (expanded ? g.title ? <div className="mb-0.5 mt-3 px-3 text-[10.5px] font-semibold tracking-widest text-muted">{g.title}</div> : <div className="my-1.5" /> : <div className="my-1.5 h-px w-7 bg-line" />)}
              {g.items.map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`group relative flex h-11 shrink-0 items-center rounded-2xl transition ${expanded ? 'w-full gap-3 px-3' : 'h-12 w-12 justify-center'} ${active(i.href) ? 'bg-foreground text-background' : 'text-muted hover:bg-subtle hover:text-foreground'}`}
                >
                  <Icon name={i.icon} className="h-5 w-5 shrink-0" />
                  {expanded ? (
                    <>
                      <span className={`truncate text-sm ${active(i.href) ? 'font-semibold' : ''}`}>{i.label}</span>
                      {i.pending && <span className="ml-auto rounded-md bg-orange-500/15 px-1.5 text-[9px] font-bold text-orange-400">SOON</span>}
                    </>
                  ) : (
                    <>
                      {i.pending && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-orange-500" />}
                      {/* tooltip */}
                      <span className="pointer-events-none fixed left-[104px] z-50 hidden whitespace-nowrap rounded-xl border border-line bg-card px-3 py-1.5 text-xs text-foreground shadow-xl group-hover:block">
                        {i.label}
                        {i.pending ? <span className="ml-1.5 text-orange-400">· soon</span> : i.tag ? <span className="ml-1.5 text-muted">· {i.tag}</span> : null}
                      </span>
                    </>
                  )}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <button
          onClick={toggle}
          title={expanded ? 'Collapse menu' : 'Expand menu'}
          aria-label={expanded ? 'Collapse menu' : 'Expand menu'}
          className={`mt-2 flex h-11 shrink-0 items-center rounded-2xl text-muted hover:bg-subtle hover:text-foreground ${expanded ? 'w-full gap-3 px-3 text-sm' : 'w-12 justify-center'}`}
        >
          <Icon name="panel" className="h-5 w-5 shrink-0" />
          {expanded && 'Collapse'}
        </button>
      </aside>
    </>
  );
}

/** Top-bar user pill: click to open a menu with the admin pages and sign out. */
export function UserMenu({ user, admin }: { user: { name: string; role: string; initials: string; isOwner: boolean }; admin: NavItem[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative hidden sm:block">
      <button
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-12 items-center gap-2.5 rounded-full border border-line bg-card py-1 pl-1 pr-3 hover:bg-subtle"
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-[linear-gradient(135deg,#f97316,#facc15)] text-sm font-bold text-[#111]">{user.initials}</span>
        <span className="text-left leading-tight">
          <span className="block text-[13px] font-medium">{user.name}</span>
          <span className="block text-[11.5px] text-muted">
            {user.role}
            {user.isOwner ? ' · all access' : ''}
          </span>
        </span>
        <Icon name="chevron" className={`ml-1 h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 rounded-2xl border border-line bg-card p-1.5 shadow-xl">
          {admin.length > 0 && (
            <>
              <div className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold tracking-widest text-muted">ADMIN</div>
              {admin.map((i) => (
                <Link key={i.href} role="menuitem" href={i.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${path.startsWith(i.href) ? 'bg-subtle font-semibold' : 'hover:bg-subtle'}`}>
                  <Icon name={i.icon} className="h-[18px] w-[18px] text-muted" />
                  {i.label}
                </Link>
              ))}
              <div className="my-1.5 h-px bg-line" />
            </>
          )}
          <Link role="menuitem" href="/account" className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${path.startsWith('/account') ? 'bg-subtle font-semibold' : 'hover:bg-subtle'}`}>
            <Icon name="user" className="h-[18px] w-[18px] text-muted" />
            My account
          </Link>
          <a role="menuitem" href="/logout" className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-subtle">
            <Icon name="logout" className="h-[18px] w-[18px] text-muted" />
            Sign out
          </a>
        </div>
      )}
    </div>
  );
}

/** Page title (from the URL) shown in the top bar. */
const TITLES: [string, string][] = [
  ['/tickets', 'Tickets & Rides'],
  ['/velocity', 'Velocity Arcade'],
  ['/fnb', 'Food & Beverage'],
  ['/retail', 'Retail'],
  ['/tally', 'Accounts'],
  ['/crm', 'Leads & Calls'],
  ['/reviews', 'Google Reviews'],
  ['/feedback', 'Guest Feedback'],
  ['/hr', 'Staff & Attendance'],
  ['/insights', 'Insights'],
  ['/ai-analytics', 'AI Analytics'],
  ['/account', 'My account'],
  ['/admin/notifications', 'Alerts & Mail'],
  ['/admin/activity', 'Activity Log'],
  ['/admin/users', 'Users'],
  ['/admin/roles', 'Roles & Access'],
  ['/admin/sources', 'Data Sources'],
  ['/no-access', 'No access'],
];
export function PageTitle() {
  const path = usePathname();
  const t = path === '/' ? 'Overview' : (TITLES.find(([p]) => path.startsWith(p))?.[1] ?? 'Dashboard');
  return (
    <div className="mr-auto min-w-0">
      <h1 className="truncate text-[28px] font-normal leading-tight tracking-tight lg:text-[30px]">{t}</h1>
      <p className="truncate text-xs text-muted">VGP Wonder World · Executive Dashboard</p>
    </div>
  );
}
