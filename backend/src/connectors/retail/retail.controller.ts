import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Perm, Public } from '../../auth/auth.util';
import { AdminKeyGuard } from '../../common/admin-key.guard';
import { addDays, istToday, isIsoDate } from '../../common/ist-date';
import { RetailQueryService } from './retail.query.service';
import { RetailSyncService } from './retail.sync.service';

@Controller('retail')
export class RetailController {
  constructor(
    private readonly query: RetailQueryService,
    private readonly sync: RetailSyncService,
  ) {}

  /** GET /api/retail/summary?from&to&shop - retail shop sales (defaults to today). */
  @Get('summary')
  @Perm('retail', 'overview')
  summary(@Query('from') from?: string, @Query('to') to?: string, @Query('shop') shop?: string) {
    const t = istToday();
    const f = isIsoDate(from) ? from : t;
    const e = isIsoDate(to) ? to : t;
    if (f > e) throw new BadRequestException('from must be before to');
    if (f < addDays(e, -400)) throw new BadRequestException('Range too long (max 400 days)');
    return this.query.summary({ from: f, to: e, shop: shop ? String(shop).slice(0, 80) : undefined });
  }

  /** POST /api/retail/sync { from, to } (x-admin-key) - load history in the background. */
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
