import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, ParseIntPipe, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { can, clientIp, Perm, RequestUser } from '../auth/auth.util';
import { AuditService } from '../core/audit.service';
import { FeedbackService } from '../insights/feedback.service';
import { UPLOAD_SOURCES, UploadSource, UploadsService } from './uploads.service';

const source = (s: string): UploadSource => {
  if (!(s in UPLOAD_SOURCES)) throw new BadRequestException('Unknown source');
  return s as UploadSource;
};

@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly audit: AuditService,
    private readonly feedback: FeedbackService,
  ) {}

  /** Options for the upload form (report types, companies). */
  @Get('config')
  config() {
    return UPLOAD_SOURCES;
  }

  /** POST /api/uploads/:source { fileName, contentBase64, reportType, company?, periodFrom?, periodTo?, note? } */
  @Post(':source')
  @Perm('tally.upload', 'feedback.upload')
  async create(@Param('source') s: string, @Body() body: Record<string, string>, @Req() req: { user: RequestUser; headers: Record<string, unknown> }) {
    const src = source(s);
    if (!can(req.user, UPLOAD_SOURCES[src].uploadPerm)) throw new ForbiddenException('You cannot upload to this section');
    const res = await this.uploads.create(src, req.user.id, body);
    await this.audit.log(req.user, 'Uploaded file', `${UPLOAD_SOURCES[src].label}: ${String(body.fileName ?? '').slice(0, 150)}`, clientIp(req));
    // Read the visitor comments in the background; the upload itself is already saved.
    if (src === 'thoughtmetrics') void this.feedback.analyseUpload(res.id);
    return res;
  }

  @Get(':source')
  @Perm('tally.view', 'feedback.view', 'overview')
  list(@Param('source') s: string, @Req() req: { user: RequestUser }) {
    this.assertView(source(s), req.user, true);
    return this.uploads.list(source(s));
  }

  @Get(':source/latest')
  @Perm('tally.view', 'feedback.view')
  latest(@Param('source') s: string, @Req() req: { user: RequestUser }) {
    this.assertView(source(s), req.user);
    return this.uploads.latest(source(s));
  }

  /** Download the original file. */
  @Get('file/:id')
  @Perm('tally.view', 'feedback.view')
  async file(@Param('id', ParseIntPipe) id: number, @Req() req: { user: RequestUser }, @Res() res: Response) {
    const f = await this.uploads.file(id);
    this.assertView(f.source as UploadSource, req.user);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName.replace(/"/g, '')}"`);
    res.send(Buffer.from(f.content));
  }

  @Delete('file/:id')
  @Perm('settings')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: { user: RequestUser; headers: Record<string, unknown> }) {
    const res = await this.uploads.remove(id);
    await this.audit.log(req.user, 'Deleted upload', `#${id}`, clientIp(req));
    return res;
  }

  /** Viewing a section needs its view (or upload) permission; the overview may only see the upload list. */
  private assertView(src: UploadSource, u: RequestUser, overviewOk = false) {
    const cfg = UPLOAD_SOURCES[src];
    if (can(u, cfg.viewPerm) || can(u, cfg.uploadPerm) || (overviewOk && can(u, 'overview'))) return;
    throw new ForbiddenException('Your role does not have access to this section');
  }
}
