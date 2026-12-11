import { Body, Controller, Get, HttpException, Logger, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { Perm, RequestUser } from '../auth/auth.util';
import { AssistantService, ChatTurn } from './assistant.service';

/** Simple per-user limit so one person can't run up the bill: 30 questions per hour. */
const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 30;
const hits = new Map<number, number[]>();

@Controller('assistant')
export class AssistantController {
  private readonly logger = new Logger('Assistant');
  constructor(private readonly svc: AssistantService) {}

  /** GET /api/assistant/status - is the assistant switched on, and which data can this user ask about. */
  @Get('status')
  @Perm('overview', 'fnb', 'velocity', 'crm', 'hr')
  status(@Req() req: { user: RequestUser }) {
    return { enabled: this.svc.isConfigured(), tools: this.svc.toolsFor(req.user).map((t) => t.tool.name) };
  }

  /** POST /api/assistant/ask { question, history: [{role, text}] } */
  @Post('ask')
  @Perm('overview', 'fnb', 'velocity', 'crm', 'hr')
  async ask(@Req() req: { user: RequestUser }, @Body() b: { question?: string; history?: ChatTurn[] }) {
    const now = Date.now();
    const list = (hits.get(req.user.id) ?? []).filter((t) => now - t < WINDOW_MS);
    if (list.length >= LIMIT) throw new HttpException('Question limit reached (30 per hour). Please try again later.', 429);
    list.push(now);
    hits.set(req.user.id, list);

    try {
      return await this.svc.ask(req.user, String(b?.question ?? ''), Array.isArray(b?.history) ? b.history : []);
    } catch (e) {
      if (e instanceof HttpException) throw e;
      if (e instanceof Anthropic.RateLimitError) throw new HttpException('The assistant is busy right now. Please try again in a minute.', 429);
      if (e instanceof Anthropic.AuthenticationError) {
        this.logger.error('Anthropic API key was rejected');
        throw new ServiceUnavailableException('The assistant is not set up correctly (API key).');
      }
      if (e instanceof Anthropic.APIError) {
        this.logger.error(`Anthropic API error ${e.status}: ${e.message}`);
        if (/credit balance/i.test(e.message)) throw new ServiceUnavailableException('The AI credit has run out. Please add credit in the Anthropic console.');
        if (e.status === 403) throw new ServiceUnavailableException('The assistant is not allowed to use this AI model (check the Anthropic account / ANTHROPIC_MODEL).');
        if (e.status === 404) throw new ServiceUnavailableException('The AI model name is not valid (check ANTHROPIC_MODEL).');
        if (e.status === 529 || e.status === 503) throw new ServiceUnavailableException('The AI service is overloaded right now. Please try again in a minute.');
        throw new ServiceUnavailableException('The assistant could not answer right now. Please try again.');
      }
      this.logger.error(`Assistant failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('The assistant could not answer right now. Please try again.');
    }
  }
}
