import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpException, NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { can, clientIp, Perm, RequestUser } from '../auth/auth.util';
import { addDays, isIsoDate } from '../common/ist-date';
import { AlertSettings, AlertSettingsService, TOPIC_KEYS, TOPICS, WATCHED, watchKey } from '../core/alert-settings.service';
import { AuditService } from '../core/audit.service';
import { mailLayout, MailService } from '../core/mail.service';
import { NotificationService } from '../core/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { DigestService } from './digest.service';
import { ExportService } from './export.service';
import { FeedbackService } from './feedback.service';
import { InsightsService } from './insights.service';
import { MonitorService } from './monitor.service';
import { PropertyService } from './property.service';
import { LeaksService } from './leaks.service';
import { AI_PAGES, AiPage, PageAiService } from './page-ai.service';
import { ShopsService } from './shops.service';

type Req_ = { user: RequestUser; headers: Record<string, unknown> };
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

@Controller('insights')
export class InsightsController {
  private lastWritten = 0;
  constructor(
    private readonly insights: InsightsService,
    private readonly digest: DigestService,
    private readonly feedback: FeedbackService,
    private readonly exporter: ExportService,
    private readonly audit: AuditService,
    private readonly properties: PropertyService,
    private readonly leaks: LeaksService,
    private readonly pageAi: PageAiService,
    private readonly shops: ShopsService,
  ) {}

  /** AI read for one dashboard page (Leads, Reviews, Feedback, Staff, Accounts), cached per period. */
  @Get('page-ai')
  @Perm('crm', 'reviews', 'feedback.view', 'feedback.upload', 'hr', 'tally.view')
  pageRead(@Query('page') page: string, @Query('from') from: string, @Query('to') to: string, @Req() req: Req_) {
    if (!(page in AI_PAGES)) throw new BadRequestException('Unknown page');
    const p = page as AiPage;
    if (!can(req.user, AI_PAGES[p]) && !(p === 'feedback' && can(req.user, 'feedback.upload'))) throw new ForbiddenException();
    if (p !== 'feedback' && (!isIsoDate(from) || !isIsoDate(to) || from > to)) throw new BadRequestException('from/to must be YYYY-MM-DD');
    return this.pageAi.get(p, from, to);
  }

  /** Profit by F&B outlet and retail shop. */
  @Get('shops')
  @Perm('tally.view', 'fnb', 'retail')
  shopProfit(@Query('from') from: string, @Query('to') to: string) {
    if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new BadRequestException('from/to must be YYYY-MM-DD');
    return this.shops.list(from, to);
  }

  @Put('shops/costs')
  @Perm('notify', 'settings')
  async shopCosts(@Body() b: Record<string, unknown>, @Req() req: Req_) {
    const r = await this.shops.saveCosts(b);
    await this.audit.log(req.user, 'Changed shop costs', undefined, clientIp(req));
    return r;
  }

  /** Insights: where sales were lost or could be gained in a period, with causes and fixes. */
  @Get('leaks')
  @Perm('insights')
  leakOverview(@Query('from') from: string, @Query('to') to: string) {
    if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new BadRequestException('from/to must be YYYY-MM-DD');
    return this.leaks.overview(from, to);
  }

  /** AI Analytics page: Wonder World, Ice Rink and Velocity, each with its morning briefing. */
  @Get('properties')
  @Perm('insights')
  propertyOverview(@Query('from') from: string, @Query('to') to: string) {
    if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new BadRequestException('from/to must be YYYY-MM-DD');
    return this.properties.overview(from, to);
  }

  @Get('outlook')
  @Perm('insights')
  outlook(@Query('month') month?: string) {
    return this.insights.outlook(month || undefined);
  }

  @Put('targets/:month')
  @Perm('notify')
  async targets(@Param('month') month: string, @Body() b: Record<string, unknown>, @Req() req: Req_) {
    const res = await this.insights.saveTargets(month, b ?? {});
    await this.audit.log(req.user, 'Changed targets', month, clientIp(req));
    return res;
  }

  @Get('weekly')
  @Perm('insights')
  weekly() {
    return this.digest.weeklyList();
  }

  /** Write the note for the last 7 full days now (uses AI credit, so at most once in 5 minutes). */
  @Post('weekly')
  @Perm('notify')
  async writeWeekly(@Req() req: Req_) {
    if (Date.now() - this.lastWritten < 5 * 60_000) throw new HttpException('The note was just written. Please wait 5 minutes.', 429);
    this.lastWritten = Date.now();
    await this.digest.writeWeekly();
    await this.audit.log(req.user, 'Wrote weekly insight', undefined, clientIp(req));
    return { ok: true };
  }

  @Get('issues')
  @Perm('feedback.view', 'feedback.upload')
  issues() {
    return this.feedback.issues(90);
  }

  /** Feedback page: each property's latest survey report, vs its previous one. */
  @Get('feedback/properties')
  @Perm('feedback.view', 'feedback.upload')
  feedbackByProperty() {
    return this.feedback.byProperty();
  }

  @Post('issues/:uploadId/read')
  @Perm('feedback.upload', 'notify')
  readAgain(@Param('uploadId', ParseIntPipe) id: number) {
    return this.feedback.analyseUpload(id);
  }

  /** GET /api/insights/export?from&to&format=xlsx|pdf - sections follow the user's permissions. */
  @Get('export')
  @Perm('overview', 'insights')
  async export(@Query('from') from: string, @Query('to') to: string, @Query('format') format: string, @Req() req: Req_, @Res() res: Response) {
    if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new BadRequestException('from/to must be YYYY-MM-DD');
    if (from < addDays(to, -400)) throw new BadRequestException('The longest period is 400 days');
    if (format !== 'xlsx' && format !== 'pdf') throw new BadRequestException('format must be xlsx or pdf');
    const file = format === 'pdf' ? await this.exporter.pdf(req.user, from, to) : await this.exporter.excel(req.user, from, to);
    await this.audit.log(req.user, 'Exported report', `${format.toUpperCase()} ${from} to ${to}`, clientIp(req));
    res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="VGP-report-${from}-to-${to}.${format}"`);
    res.send(file);
  }
}

@Controller('notifications')
@Perm('alerts')
export class NotificationsController {
  constructor(private readonly notes: NotificationService) {}

  @Get()
  list(@Req() req: Req_) {
    return this.notes.listFor(req.user);
  }
  @Post('read')
  read(@Req() req: Req_) {
    return this.notes.markRead(req.user);
  }
}

/** Alerts & Mail page (owner / administrators). */
@Controller('alerts')
@Perm('notify')
export class AlertsController {
  private lastTest = 0;
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AlertSettingsService,
    private readonly mail: MailService,
    private readonly monitor: MonitorService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async get() {
    const [settings, recipients, sources, log] = await Promise.all([this.settings.get(), this.prisma.mailRecipient.findMany({ orderBy: { id: 'asc' } }), this.monitor.sources(), this.mail.recentLog()]);
    return {
      mail: { configured: this.mail.configured(), sender: this.mail.sender() || null },
      topics: TOPICS,
      settings,
      recipients,
      sources,
      watchable: WATCHED.map((w) => ({ key: watchKey(w), label: w.label })),
      syncEnabled: process.env.SYNC_ENABLED === 'true',
      log,
    };
  }

  @Put('settings')
  async save(@Body() b: Partial<AlertSettings>, @Req() req: Req_) {
    const res = await this.settings.save(b ?? {});
    await this.audit.log(req.user, 'Changed alert settings', undefined, clientIp(req));
    return res;
  }

  private clean(b: { email?: string; name?: string; topics?: string[] }) {
    const email = String(b?.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 150) throw new BadRequestException('Enter a valid email address');
    return { email, name: b.name?.trim().slice(0, 80) || null, topics: TOPIC_KEYS.filter((t) => b.topics?.includes(t)) };
  }

  @Post('recipients')
  async add(@Body() b: { email?: string; name?: string; topics?: string[] }, @Req() req: Req_) {
    const data = this.clean(b);
    if (await this.prisma.mailRecipient.findUnique({ where: { email: data.email } })) throw new BadRequestException('This email is already in the list');
    if ((await this.prisma.mailRecipient.count()) >= 50) throw new BadRequestException('The list is full (50 people)');
    const r = await this.prisma.mailRecipient.create({ data });
    await this.audit.log(req.user, 'Added mail recipient', `${data.email}: ${data.topics.join(', ') || 'nothing'}`, clientIp(req));
    return r;
  }

  @Patch('recipients/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() b: { name?: string; topics?: string[]; active?: boolean }, @Req() req: Req_) {
    const cur = await this.prisma.mailRecipient.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('Recipient not found');
    const r = await this.prisma.mailRecipient.update({
      where: { id },
      data: { topics: Array.isArray(b?.topics) ? TOPIC_KEYS.filter((t) => b.topics!.includes(t)) : undefined, active: typeof b?.active === 'boolean' ? b.active : undefined },
    });
    await this.audit.log(req.user, 'Changed mail recipient', `${r.email}: ${r.active ? r.topics.join(', ') || 'nothing' : 'paused'}`, clientIp(req));
    return r;
  }

  @Delete('recipients/:id')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: Req_) {
    const cur = await this.prisma.mailRecipient.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('Recipient not found');
    await this.prisma.mailRecipient.delete({ where: { id } });
    await this.audit.log(req.user, 'Removed mail recipient', cur.email, clientIp(req));
    return { ok: true };
  }

  /** Send a test mail to one person in the list. */
  @Post('recipients/:id/test')
  async test(@Param('id', ParseIntPipe) id: number) {
    const cur = await this.prisma.mailRecipient.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('Recipient not found');
    if (Date.now() - this.lastTest < 10_000) throw new HttpException('Please wait a few seconds between tests.', 429);
    this.lastTest = Date.now();
    try {
      await this.mail.deliver('test', [cur.email], 'Test mail from the VGP Dashboard', mailLayout('Mail works', '<p style="margin:0">This is a test. Alerts and summaries will arrive at this address.</p>', { href: '/admin/notifications', label: 'Open Alerts & Mail' }));
    } catch (e) {
      throw new BadRequestException(`Not sent: ${(e as Error).message.slice(0, 200)}`);
    }
    return { ok: true };
  }
}
