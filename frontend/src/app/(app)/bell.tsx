'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './sidebar';

type Item = { id: string; severity: 'info' | 'warning' | 'critical'; title: string; body: string; link: string | null; createdAt: string; resolvedAt: string | null; read: boolean };
const DOT = { info: 'bg-sky-500', warning: 'bg-amber-500', critical: 'bg-rose-500' };
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/** Header bell: alerts and notices. Opening it marks them as read. */
export function Bell() {
  const path = usePathname();
  const [data, setData] = useState<{ unread: number; items: Item[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const load = useCallback(() => {
    fetch('/bell').then((r) => r.json()).then(setData).catch(() => undefined);
  }, []);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 120_000);
    return () => clearInterval(t);
  }, [load, path]);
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

  const toggle = () => {
    setOpen(!open);
    if (!open && data.unread) fetch('/bell', { method: 'POST' }).then(() => setData((d) => ({ ...d, unread: 0 }))).catch(() => undefined);
  };

  return (
    <div ref={ref} className="relative">
      <button onClick={toggle} aria-label={data.unread ? `Notifications, ${data.unread} new` : 'Notifications'} aria-expanded={open} className="relative grid h-12 w-12 place-items-center rounded-full border border-line bg-card hover:bg-subtle">
        <Icon name="bell" className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 max-h-[70vh] w-[min(400px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-card p-1.5 shadow-xl">
          <div className="px-3 pb-1 pt-1.5 text-sm font-semibold">Notifications</div>
          {!data.items.length && <p className="px-3 py-6 text-center text-sm text-muted">Nothing to report. Alerts will appear here.</p>}
          {data.items.map((i) => (
            <Link key={i.id} href={i.link ?? '/'} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-subtle">
              <i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.resolvedAt ? 'bg-emerald-500' : DOT[i.severity]}`} />
              <span className="min-w-0">
                <span className={`block text-sm ${i.read ? '' : 'font-semibold'}`}>{i.title}</span>
                <span className="mt-0.5 line-clamp-4 block whitespace-pre-line break-words text-xs text-muted">{i.body}</span>
                <span className="mt-1 block text-[11px] text-muted">
                  {ago(i.createdAt)}
                  {i.resolvedAt && <b className="ml-1.5 font-semibold text-emerald-600 dark:text-emerald-400">Fixed</b>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
