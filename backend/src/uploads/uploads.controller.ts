import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, ParseIntPipe, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { can, Perm, RequestUser } from '../auth/auth.util';
import { UPLOAD_SOURCES, UploadSource, UploadsService } from './uploads.service';

const source = (s: string): UploadSource => {
  if (!(s in UPLOAD_SOURCES)) throw new BadRequestException('Unknown source');
  return s as UploadSource;
};

@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  /** Options for the upload form (report types, companies). */
  @Get('config')
  config() {
    return UPLOAD_SOURCES;
  }

  /** POST /api/uploads/:source { fileName, contentBase64, reportType, company?, periodFrom?, periodTo?, note? } */
  @Post(':source')
  @Perm('tally.upload', 'feedback.upload')
  create(@Param('source') s: string, @Body() body: Record<string, string>, @Req() req: { user: RequestUser }) {
    const src = source(s);
    if (!can(req.user, UPLOAD_SOURCES[src].uploadPerm)) throw new ForbiddenException('You cannot upload to this section');
    return this.uploads.create(src, req.user.id, body);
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
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.uploads.remove(id);
  }

  /** Viewing a section needs its view (or upload) permission; the overview may only see the upload list. */
  private assertView(src: UploadSource, u: RequestUser, overviewOk = false) {
    const cfg = UPLOAD_SOURCES[src];
    if (can(u, cfg.viewPerm) || can(u, cfg.uploadPerm) || (overviewOk && can(u, 'overview'))) return;
    throw new ForbiddenException('Your role does not have access to this section');
  }
}
