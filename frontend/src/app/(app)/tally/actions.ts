'use server';

import { revalidatePath } from 'next/cache';
import { apiSend } from '@/lib/api';

export type CostState = { ok?: string; error?: string };

/** Saves the cost % and monthly fixed costs entered for each shop. */
export async function saveShopCosts(_prev: CostState, form: FormData): Promise<CostState> {
  const body: Record<string, { cogsPct: number; monthly: number }> = {};
  for (const key of form.getAll('key').map(String)) {
    const cogsPct = Number(String(form.get(`cogs:${key}`) ?? '').replace(/[^\d.]/g, '') || 0);
    const monthly = Number(String(form.get(`monthly:${key}`) ?? '').replace(/[^\d.]/g, '') || 0);
    body[key] = { cogsPct, monthly };
  }
  const res = await apiSend('PUT', '/insights/shops/costs', body);
  if (!res.ok) return { error: (res.data as { message?: string }).message ?? 'Could not save the costs.' };
  revalidatePath('/tally');
  return { ok: 'Saved. Profit by shop is updated.' };
}
