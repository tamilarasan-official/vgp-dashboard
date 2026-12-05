import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Perm, Public } from '../../auth/auth.util';
import { AdminKeyGuard } from '../../common/admin-key.guard';
import { addDays, istToday, isIsoDate } from '../../common/ist-date';
import { PrismaService } from '../../prisma/prisma.service';
import { PetpoojaQueryService } from './petpooja.query.service';
import { PetpoojaSyncService } from './petpooja.sync.service';

const PROPERTY_CODES = ['WW', 'IR', 'VEL', 'FLY', 'OUT']; // OUT = roadside outlets outside the VGP properties

@Controller('petpooja')
export class PetpoojaController {
  constructor(
    private readonly query: PetpoojaQueryService,
    private readonly sync: PetpoojaSyncService,
    private readonly prisma: PrismaService,
  ) {}

  /** GET /api/petpooja/summary?from&to&property&outlet - F&B sales (defaults to today). */
  @Get('summary')
  @Perm('fnb', 'overview')
  summary(@Query('from') from?: string, @Query('to') to?: string, @Query('property') property?: string, @Query('outlet') outlet?: string) {
    const t = istToday();
    const f = isIsoDate(from) ? from : t;
    const e = isIsoDate(to) ? to : t;
    if (f > e) throw new BadRequestException('from must be before to');
    if (f < addDays(e, -400)) throw new BadRequestException('Range too long (max 400 days)');
    return this.query.summary({ from: f, to: e, property: property || undefined, outlet: outlet || undefined });
  }

  @Get('outlets')
  @Perm('fnb', 'settings')
  outlets() {
    return this.prisma.ppOutlet.findMany({ orderBy: { name: 'asc' } });
  }

  /** PUT /api/petpooja/outlets/:restId { propertyCode } - which property an outlet belongs to. */
  @Put('outlets/:restId')
  @Perm('settings')
  async mapOutlet(@Param('restId') restId: string, @Body() b: { propertyCode?: string | null; active?: boolean }) {
    const code = b?.propertyCode ? String(b.propertyCode) : null;
    if (code && !PROPERTY_CODES.includes(code)) throw new BadRequestException('Unknown property');
    const outlet = await this.prisma.ppOutlet.findUnique({ where: { restId } });
    if (!outlet) throw new NotFoundException('Outlet not found');
    return this.prisma.ppOutlet.update({ where: { restId }, data: { propertyCode: code, active: typeof b.active === 'boolean' ? b.active : undefined } });
  }

  /** POST /api/petpooja/sync { from, to } (x-admin-key) - load history in the background. */
  @Post('sync')
  @Public()
  @UseGuards(AdminKeyGuard)
  start(@Body() b: { from?: string; to?: string }) {
    const to = isIsoDate(b?.to) ? b.to : istToday();
    const from = isIsoDate(b?.from) ? b.from : addDays(to, -1);
    if (from > to || from < addDays(to, -800)) throw new BadRequestException('Invalid range (max 800 days)');
    if (this.sync.isRunning()) return { started: false, message: 'A sync is already running' };
    this.sync.syncRange(from, to, from < addDays(to, -7) ? 'backfill' : 'manual').catch(() => undefined);
    return { started: true, from, to };
  }
}
