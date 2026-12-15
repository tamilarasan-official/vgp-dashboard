import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';

/** Set ANTHROPIC_MODEL in the environment to change model (e.g. claude-opus-5-5, claude-haiku-5-5). */
export const AI_MODEL = () => process.env.ANTHROPIC_MODEL?.trim() || 'claude-sonnet-5-5';

/** One-shot Claude calls for background jobs. Callers must handle failure (a plain version without AI is always available). */
@Injectable()
export class AiService {
  private readonly logger = new Logger('AI');
  private client: Anthropic | null = null;

  configured() {
    return !!process.env.ANTHROPIC_API_KEY;
  }

  /** Ask for an answer that matches a JSON schema. Returns null when AI is unavailable or declines. */
  async json<T>(system: string, user: string, schema: Record<string, unknown>, effort: 'low' | 'medium' = 'low'): Promise<T | null> {
    if (!this.configured()) return null;
    this.client ??= new Anthropic({ timeout: 180_000 });
    try {
      const res = await this.client.messages.create({
        model: AI_MODEL(),
        max_tokens: 16_000,
        system,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: user }],
      });
      if (res.stop_reason !== 'end_turn') {
        this.logger.warn(`Answer not usable (stop reason ${res.stop_reason})`);
        return null;
      }
      const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
      return JSON.parse(text) as T;
    } catch (e) {
      this.logger.error(`Claude request failed: ${(e as Error).message}`);
      return null;
    }
  }
}
