'use server';

import { revalidatePath } from 'next/cache';
import { apiSend } from '@/lib/api';

export type UploadState = { ok?: string; error?: string };

const MAX_BYTES = 15 * 1024 * 1024;

export async function uploadFile(_prev: UploadState, form: FormData): Promise<UploadState> {
  const source = String(form.get('source') ?? '');
  if (!['tally', 'thoughtmetrics'].includes(source)) return { error: 'Unknown section.' };
  const files = form.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: 'Choose a file to upload.' };
  if (files.length > 20) return { error: 'Upload at most 20 files at a time.' };
  for (const f of files) {
    if (f.size > MAX_BYTES) return { error: `${f.name} is larger than 15 MB.` };
    if (!/\.(xlsx|xls|csv|pdf)$/i.test(f.name)) return { error: `${f.name}: only Excel (.xlsx / .xls), CSV or PDF files.` };
  }

  const ok: string[] = [];
  const failed: string[] = [];
  for (const file of files) {
    const res = await apiSend<{ id: number; rowCount: number; readable: boolean; imported?: { company: string; register: string; from: string; to: string; vouchers: number } | null }>('POST', `/uploads/${source}`, {
      fileName: file.name,
      contentBase64: Buffer.from(await file.arrayBuffer()).toString('base64'),
      reportType: String(form.get('reportType') ?? 'other'),
      company: String(form.get('company') ?? '') || undefined,
      periodFrom: String(form.get('periodFrom') ?? '') || undefined,
      periodTo: String(form.get('periodTo') ?? '') || undefined,
      note: String(form.get('note') ?? '') || undefined,
    });
    if (!res.ok) {
      failed.push(`${file.name}: ${(res.data as { message?: string }).message ?? `upload failed (${res.status})`}`);
      continue;
    }
    const d = res.data as { rowCount: number; readable: boolean; imported?: { company: string; register: string; from: string; to: string; vouchers: number } | null };
    const dmy = (s: string) => s.split('-').reverse().join('-');
    ok.push(
      d.imported
        ? `${file.name}: ${d.imported.register} Register, ${d.imported.company}, ${dmy(d.imported.from)} to ${dmy(d.imported.to)} – ${d.imported.vouchers.toLocaleString('en-IN')} vouchers saved.`
        : d.readable
          ? `${file.name}: uploaded – ${d.rowCount.toLocaleString('en-IN')} rows read.`
          : `${file.name}: uploaded – file saved.`,
    );
  }
  revalidatePath(source === 'tally' ? '/tally' : '/feedback');
  if (failed.length) return { error: [...failed, ...ok].join('\n') };
  return { ok: ok.join('\n') };
}

export async function deleteUpload(form: FormData) {
  const id = Number(form.get('id'));
  const path = String(form.get('path') ?? '/tally');
  if (Number.isInteger(id)) await apiSend('DELETE', `/uploads/file/${id}`);
  revalidatePath(path);
}
