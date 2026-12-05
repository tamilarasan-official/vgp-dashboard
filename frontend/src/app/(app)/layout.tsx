import { redirect } from 'next/navigation';
import { can, getMe } from '@/lib/api';
import { ThemeToggle } from '@/components/theme-toggle';
import { NavGroup, Sidebar } from './sidebar';

/** Menu, grouped like the design. Each item shows only if the user's role has its permission. */
const MENU: { title: string; items: { href: string; label: string; icon: string; perm: string; tag?: string; pending?: boolean }[] }[] = [
  { title: '', items: [{ href: '/', label: 'Overview', icon: '▦', perm: 'overview' }] },
  {
    title: 'REVENUE',
    items: [
      { href: '/tickets', label: 'Tickets & Rides', icon: '🎟', perm: 'tickets', pending: true },
      { href: '/velocity', label: 'Velocity Arcade', icon: '🕹', perm: 'velocity', tag: 'FunSquare' },
      { href: '/fnb', label: 'Food & Beverage', icon: '🍽', perm: 'fnb', tag: 'Petpooja' },
      { href: '/retail', label: 'Retail', icon: '🛍', perm: 'retail', pending: true },
      { href: '/tally', label: 'Accounts', icon: '₹', perm: 'tally.view|tally.upload', tag: 'Tally' },
    ],
  },
  {
    title: 'CUSTOMERS',
    items: [
      { href: '/crm', label: 'Leads & Calls', icon: '☎', perm: 'crm', tag: 'Zoho' },
      { href: '/reviews', label: 'Google Reviews', icon: '★', perm: 'reviews', pending: true },
      { href: '/feedback', label: 'Guest Feedback', icon: '☺', perm: 'feedback.view|feedback.upload', tag: 'T. Metrics' },
    ],
  },
  { title: 'PEOPLE', items: [{ href: '/hr', label: 'Staff & Attendance', icon: '👥', perm: 'hr', tag: 'greytHR' }] },
  {
    title: 'ADMIN',
    items: [
      { href: '/admin/users', label: 'Users', icon: '👤', perm: 'users' },
      { href: '/admin/roles', label: 'Roles & Access', icon: '⚿', perm: 'users' },
      { href: '/admin/sources', label: 'Data Sources', icon: '⛁', perm: 'settings' },
    ],
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');

  const groups: NavGroup[] = MENU.map((g) => ({
    title: g.title,
    items: g.items.filter((i) => i.perm.split('|').some((p) => can(me, p))).map(({ perm: _p, ...rest }) => rest),
  })).filter((g) => g.items.length);

  return (
    <div className="min-h-screen bg-background lg:flex lg:gap-4 lg:p-4">
      <Sidebar
        groups={groups}
        user={{ name: me.name, role: me.roleName }}
        footer={
          <div className="space-y-2">
            <ThemeToggle />
            <a href="/logout" className="block rounded-lg border border-line px-3 py-1.5 text-center text-xs hover:bg-subtle">
              Sign out
            </a>
          </div>
        }
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
