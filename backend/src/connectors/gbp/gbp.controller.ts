import { BadRequestException, Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Perm, RequestUser } from '../../auth/auth.util';
import { addDays, istToday, isIsoDate } from '../../common/ist-date';
import { GbpClient, gbpConfigured } from './gbp.client';
import { GbpQueryService } from './gbp.query.service';
import { GbpSyncService } from './gbp.sync.service';

@Controller('gbp')
export class GbpController {
  constructor(
    private readonly client: GbpClient,
    private readonly query: GbpQueryService,
    private readonly sync: GbpSyncService,
  ) {}

  /** GET /api/gbp/summary?from&to&property - Google reviews (default: last 30 days). */
  @Get('summary')
  @Perm('reviews', 'overview')
  summary(@Query('from') from?: string, @Query('to') to?: string, @Query('property') property?: string) {
    const t = istToday();
    const e = isIsoDate(to) ? to : t;
    const f = isIsoDate(from) ? from : addDays(e, -29);
    if (f > e) throw new BadRequestException('from must be before to');
    if (f < addDays(e, -800)) throw new BadRequestException('Range too long');
    const p = property && /^[A-Z]{2,4}$/.test(property) ? property : undefined;
    return this.query.summary({ from: f, to: e, property: p });
  }

  @Get('status')
  @Perm('reviews', 'settings')
  async status() {
    return { configured: gbpConfigured(), connected: await this.client.connected(), running: this.sync.isRunning() };
  }

  /** Step 1 of "Connect Google": the consent URL (owner / settings only). */
  @Get('auth-url')
  @Perm('settings')
  authUrl(@Req() req: { user: RequestUser }) {
    return this.client.authUrl(req.user.id);
  }

  /** Step 2: the code Google sent back. Starts the first full sync in the background. */
  @Post('connect')
  @Perm('settings')
  async connect(@Body() b: { code?: string; state?: string }, @Req() req: { user: RequestUser }) {
    if (!b?.code || !b?.state) throw new BadRequestException('Missing code');
    await this.client.connect(req.user.id, String(b.code), String(b.state));
    if (!this.sync.isRunning()) this.sync.sync('full').catch(() => undefined);
    return { connected: true };
  }

  @Post('sync')
  @Perm('settings')
  start() {
    if (this.sync.isRunning()) return { started: false, message: 'A sync is already running' };
    this.sync.sync('manual').catch(() => undefined);
    return { started: true };
  }

  @Post('disconnect')
  @Perm('settings')
  async disconnect() {
    await this.client.disconnect();
    return { connected: false };
  }
}
