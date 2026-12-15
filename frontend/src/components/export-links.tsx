/** Download the report for a period as Excel or PDF. */
export function ExportLinks({ from, to }: { from: string; to: string }) {
  const cls = 'inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-background px-3.5 text-[12.5px] text-muted hover:text-foreground';
  const icon = (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 4v11m-4-4 4 4 4-4M5 20h14" />
    </svg>
  );
  return (
    <span className="inline-flex gap-1.5">
      {(['xlsx', 'pdf'] as const).map((f) => (
        <a key={f} href={`/export?from=${from}&to=${to}&format=${f}`} title={`Download this period as ${f === 'pdf' ? 'PDF' : 'Excel'}`} className={cls}>
          {icon}
          {f === 'pdf' ? 'PDF' : 'Excel'}
        </a>
      ))}
    </span>
  );
}
