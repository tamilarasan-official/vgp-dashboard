/** A full data table that only appears when its card is expanded to full screen (see CardShell). */
export function DetailTable({ title = 'Details', columns, rows, total, note }: { title?: string; columns: { label: string; num?: boolean }[]; rows: React.ReactNode[][]; total?: React.ReactNode[]; note?: string }) {
  if (!rows.length) return null;
  return (
    <div className="xonly mt-6 border-t border-line pt-5">
      <h3 className="mb-2 text-[13px] font-medium text-muted">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px] tabular-nums">
          <thead>
            <tr className="text-left text-[11.5px] uppercase tracking-wide text-muted">
              {columns.map((c) => (
                <th key={c.label} className={`border-b border-line pb-2 pr-4 font-medium last:pr-0 ${c.num ? 'text-right' : ''}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line/60 hover:bg-subtle/60">
                {r.map((cell, j) => (
                  <td key={j} className={`py-2 pr-4 last:pr-0 ${columns[j]?.num ? 'text-right' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {total && (
            <tfoot>
              <tr className="font-semibold">
                {total.map((cell, j) => (
                  <td key={j} className={`pt-2.5 pr-4 last:pr-0 ${columns[j]?.num ? 'text-right' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {note && <p className="mt-2 text-[11.5px] text-muted">{note}</p>}
    </div>
  );
}

export const share = (v: number, total: number) => (total ? `${((v / total) * 100).toFixed(1)}%` : '–');
