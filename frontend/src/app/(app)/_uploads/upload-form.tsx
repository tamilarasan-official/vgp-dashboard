'use client';

import { useActionState, useRef } from 'react';
import { uploadFile, type UploadState } from './actions';

type Props = {
  source: 'tally' | 'thoughtmetrics';
  reportTypes: { value: string; label: string }[];
  companies: string[];
  hint: string;
  multiple?: boolean;
  /** Upload box for one fixed company / property (no picker). */
  fixedCompany?: string;
  title?: string;
};

const field = 'mt-1 w-full rounded-xl border border-line bg-background px-3 py-2 text-sm outline-none focus:border-accent';

export function UploadForm({ source, reportTypes, companies, hint, multiple = false, fixedCompany, title }: Props) {
  const [state, action, pending] = useActionState<UploadState, FormData>(async (prev, form) => {
    const r = await uploadFile(prev, form);
    if (r.ok) formRef.current?.reset();
    return r;
  }, {});
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={action} className="surface rounded-[26px] border border-line p-5">
      <h2 className="font-semibold">{title ?? 'Upload a report'}</h2>
      <p className="mb-4 text-xs text-muted">{hint}</p>
      <input type="hidden" name="source" value={source} />
      {fixedCompany && <input type="hidden" name="company" value={fixedCompany} />}
      <div className={`grid gap-3 ${fixedCompany ? '' : 'sm:grid-cols-2 lg:grid-cols-4'}`}>
        <label className="text-sm">
          <span className="text-muted">Report</span>
          <select name="reportType" className={field} required>
            {reportTypes.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </label>
        {!fixedCompany && companies.length > 0 && (
          <label className="text-sm">
            <span className="text-muted">Company</span>
            <select name="company" className={field}>
              {multiple && <option value="">Detect from file</option>}
              {companies.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        <label className="text-sm">
          <span className="text-muted">Period from</span>
          <input type="date" name="periodFrom" className={field} />
        </label>
        <label className="text-sm">
          <span className="text-muted">Period to</span>
          <input type="date" name="periodTo" className={field} />
        </label>
      </div>
      <div className={`mt-3 grid gap-3 ${fixedCompany ? '' : 'sm:grid-cols-[2fr_3fr_auto] sm:items-end'}`}>
        <label className="text-sm">
          <span className="text-muted">{multiple ? 'Files (select one or more) – .xlsx, .xls, .csv, .pdf – max 15 MB each' : 'File (.xlsx, .xls, .csv, .pdf – max 15 MB)'}</span>
          <input type="file" name="file" accept=".xlsx,.xls,.csv,.pdf" required multiple={multiple} className={`${field} file:mr-3 file:rounded file:border-0 file:bg-subtle file:px-2 file:py-1`} />
        </label>
        <label className="text-sm">
          <span className="text-muted">Note (optional)</span>
          <input type="text" name="note" maxLength={300} className={field} />
        </label>
        <button type="submit" disabled={pending} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:opacity-90 disabled:opacity-60">
          {pending ? 'Uploading…' : 'Upload'}
        </button>
      </div>
      {state.error && <p className="mt-3 whitespace-pre-line text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state.ok && <p className="mt-3 whitespace-pre-line text-sm text-emerald-600 dark:text-emerald-400">{state.ok}</p>}
    </form>
  );
}
