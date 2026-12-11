import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Perm, Public } from '../../auth/auth.util';
import { AdminKeyGuard } from '../../common/admin-key.guard';
import { addDays, istToday, isIsoDate } from '../../common/ist-date';
import { SemnoxQueryService } from './semnox.query.service';
import { SemnoxSyncService } from './semnox.sync.service';

@Controller('semnox')
export class SemnoxController {
  constructor(
    private readonly query: SemnoxQueryService,
    private readonly sync: SemnoxSyncService,
  ) {}

  /** GET /api/semnox/summary?from&to&property - ticket / entry sales (defaults to today). */
  @Get('summary')
  @Perm('tickets', 'overview')
  summary(@Query('from') from?: string, @Query('to') to?: string, @Query('property') property?: string) {
    const t = istToday();
    const f = isIsoDate(from) ? from : t;
    const e = isIsoDate(to) ? to : t;
    if (f > e) throw new BadRequestException('from must be before to');
    if (f < addDays(e, -400)) throw new BadRequestException('Range too long (max 400 days)');
    if (property && !['WW', 'IR'].includes(property)) throw new BadRequestException('Unknown property');
    return this.query.summary({ from: f, to: e, property: property || undefined });
  }

  /** POST /api/semnox/sync { from, to } (x-admin-key) - load history in the background (about 20 s per site per day). */
  @Post('sync')
  @Public()
  @UseGuards(AdminKeyGuard)
  start(@Body() b: { from?: string; to?: string }) {
    const to = isIsoDate(b?.to) ? b.to : istToday();
    const from = isIsoDate(b?.from) ? b.from : addDays(to, -1);
    if (from > to || from < addDays(to, -400)) throw new BadRequestException('Invalid range (max 400 days)');
    if (this.sync.isRunning()) return { started: false, message: 'A sync is already running' };
    this.sync.syncRange(from, to, from < addDays(to, -7) ? 'backfill' : 'manual').catch(() => undefined);
    return { started: true, from, to };
  }
}
