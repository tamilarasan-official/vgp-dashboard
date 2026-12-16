'use client';

import { useEffect, useId, useRef, useState } from 'react';

const ICON = { open: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', close: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' };

/**
 * A dashboard card with an expand button in its top corner (cards with a header only). Expanded, the card fills the screen
 * (charts are SVG, so they redraw larger); Esc, the button or a click outside closes it.
 */
export function CardShell({ head, children, className = '', base = 'surface rounded-[26px] border border-line p-5 lg:p-6', label = 'card' }: { head?: React.ReactNode; children: React.ReactNode; className?: string; base?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      btn.current?.focus();
    };
  }, [open]);

  const button = (
    <button
      ref={btn}
      type="button"
      onClick={() => setOpen((o) => !o)}
      aria-expanded={open}
      aria-controls={id}
      title={open ? 'Close full screen (Esc)' : `Expand ${label} to full screen`}
      aria-label={open ? 'Close full screen' : `Expand ${label} to full screen`}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-background text-muted transition hover:text-foreground"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={open ? ICON.close : ICON.open} />
      </svg>
    </button>
  );

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} aria-hidden />}
      <section
        id={id}
        data-expanded={open || undefined}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label={open ? label : undefined}
        className={`min-w-0 ${base} ${open ? 'fixed inset-2 z-50 overflow-y-auto shadow-2xl sm:inset-6 lg:inset-10 lg:p-8' : `relative ${className}`}`}
      >
        {head ? (
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">{head}</div>
            {button}
          </div>
        ) : null}
        {children}
      </section>
      {/* keeps the card's place in the grid while it is open */}
      {open && <div aria-hidden className={`${className} min-h-40`} />}
    </>
  );
}
