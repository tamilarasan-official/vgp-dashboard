import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { can, getMe } from '@/lib/api';
import { ThemeToggle } from '@/components/theme-toggle';
import { IconName, NavGroup, PageTitle, Sidebar, UserMenu } from './sidebar';

/** Menu, grouped. Each item shows only if the user's role has its permission. */
const MENU: { title: string; items: { href: string; label: string; icon: IconName; perm: string; tag?: string; pending?: boolean }[] }[] = [
  { title: '', items: [{ href: '/', label: 'Overview', icon: 'home', perm: 'overview' }] },
  {
    title: 'REVENUE',
    items: [
      { href: '/tickets', label: 'Tickets & Rides', icon: 'ticket', perm: 'tickets' },
      { href: '/velocity', label: 'Velocity Arcade', icon: 'arcade', perm: 'velocity', tag: 'FunSquare' },
      { href: '/fnb', label: 'Food & Beverage', icon: 'food', perm: 'fnb', tag: 'Petpooja' },
      { href: '/retail', label: 'Retail', icon: 'bag', perm: 'retail' },
      { href: '/tally', label: 'Accounts', icon: 'ledger', perm: 'tally.view|tally.upload', tag: 'Tally' },
    ],
  },
  {
    title: 'CUSTOMERS',
    items: [
      { href: '/crm', label: 'Leads & Calls', icon: 'phone', perm: 'crm', tag: 'Zoho' },
      { href: '/reviews', label: 'Google Reviews', icon: 'star', perm: 'reviews', pending: true },
      { href: '/feedback', label: 'Guest Feedback', icon: 'smile', perm: 'feedback.view|feedback.upload', tag: 'Thought Metrics' },
    ],
  },
  { title: 'PEOPLE', items: [{ href: '/hr', label: 'Staff & Attendance', icon: 'people', perm: 'hr', tag: 'greytHR' }] },
];

/** Admin pages live in the user menu (top-right), not the side menu. */
const ADMIN: { href: string; label: string; icon: IconName; perm: string }[] = [
  { href: '/admin/users', label: 'Users', icon: 'user', perm: 'users' },
  { href: '/admin/roles', label: 'Roles & Access', icon: 'key', perm: 'users' },
  { href: '/admin/sources', label: 'Data Sources', icon: 'plug', perm: 'settings' },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');

  const groups: NavGroup[] = MENU.map((g) => ({
    title: g.title,
    items: g.items.filter((i) => i.perm.split('|').some((p) => can(me, p))).map(({ perm: _p, ...rest }) => rest),
  })).filter((g) => g.items.length);
  const admin = ADMIN.filter((i) => can(me, i.perm)).map(({ perm: _p, ...rest }) => rest);
  const initials = me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const expanded = (await cookies()).get('vgp_sidebar')?.value === 'open';

  return (
    <div className="min-h-screen bg-background lg:flex lg:gap-5 lg:p-4">
      <Sidebar groups={groups} admin={admin} user={{ name: me.name, role: me.roleName }} expanded={expanded} />
      <div className="min-w-0 flex-1">
        {/* top bar */}
        <header className="flex flex-wrap items-center gap-3 px-4 pb-4 pt-4 lg:px-1 lg:pt-1">
          <PageTitle />
          <div className="hidden sm:block">
            <ThemeToggle compact />
          </div>
          <UserMenu user={{ name: me.name, role: me.roleName, initials, isOwner: me.isOwner }} admin={admin} />
          <a href="/logout" title="Sign out" className="hidden h-12 w-12 place-items-center rounded-full border border-line bg-card text-muted hover:text-foreground sm:grid">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10" />
            </svg>
          </a>
        </header>
        {children}
      </div>
    </div>
  );
}
