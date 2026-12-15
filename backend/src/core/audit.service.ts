import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type Who = { id?: number; name?: string } | null | undefined;

/** Activity log. Writing it must never break the action itself. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  constructor(private readonly prisma: PrismaService) {}

  async log(who: Who, action: string, detail?: string, ip?: string) {
    try {
      await this.prisma.auditLog.create({
        data: { userId: who?.id ?? null, userName: who?.name ?? null, action, detail: detail?.slice(0, 300) ?? null, ip: ip?.slice(0, 60) ?? null },
      });
    } catch (e) {
      this.logger.error(`Could not write audit entry "${action}": ${(e as Error).message}`);
    }
  }

  async recent(take = 200) {
    const rows = await this.prisma.auditLog.findMany({ orderBy: { id: 'desc' }, take });
    return rows.map(({ id, ...r }) => ({ id: String(id), ...r }));
  }
}
