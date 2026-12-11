'use server';

import { apiSend } from '@/lib/api';

export type Turn = { role: 'user' | 'assistant'; text: string };
export type AskResult = { ok: true; answer: string } | { ok: false; error: string };

/** Sends a question (plus recent turns) to the backend assistant. */
export async function askAssistant(question: string, history: Turn[]): Promise<AskResult> {
  const q = String(question ?? '').trim().slice(0, 1000);
  if (!q) return { ok: false, error: 'Type a question first.' };
  try {
    const res = await apiSend<{ answer: string }>('POST', '/assistant/ask', { question: q, history: history.slice(-6) });
    if (!res.ok) {
      const m = (res.data as { message?: string | string[] })?.message;
      return { ok: false, error: (Array.isArray(m) ? m.join(', ') : m) || 'The assistant could not answer right now.' };
    }
    return { ok: true, answer: (res.data as { answer: string }).answer };
  } catch {
    return { ok: false, error: 'The assistant could not be reached. Please try again.' };
  }
}
