import { Injectable, Logger } from '@nestjs/common';
import { can, RequestUser } from '../auth/auth.util';
import { PrismaService } from '../prisma/prisma.service';
import { AlertSettingsService, Topic } from './alert-settings.service';
import { esc, mailLayout, MailService } from './mail.service';

export type NewNote = {
  topic: Topic;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string; // plain text; line breaks are kept
  link: string;
  perm: string;
  /** Same key = same event: it is never raised twice while open (or ever, for one-off events). */
  key: string;
};

const toHtml = (text: string) => text.split('\n').map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join('');

/** Bell notifications for owner / administrators, plus the matching mail. */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger('Notify');
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly settings: AlertSettingsService,
  ) {}

  private async mailNote(id: bigint, topic: Topic, title: string, body: string, link: string) {
    if (!this.mail.configured()) return;
    try {
      const people = await this.mail.send(topic, title, mailLayout(title, toHtml(body), { href: link, label: 'Open dashboard' }));
      if (!people) return; // nobody on the list yet: an open problem is mailed as soon as someone is added
      await this.prisma.notification.update({ where: { id }, data: { lastMailedAt: new Date() } });
    } catch (e) {
      this.logger.warn(`Mail for notification ${id} failed: ${(e as Error).message}`); // also in the mail log
    }
  }

  /** One-off event (a review, a complaint theme in one report). Returns false if already raised. */
  async raiseOnce(n: NewNote, mail = true) {
    if (!(await this.settings.get()).enabled[n.topic]) return false;
    if (await this.prisma.notification.findFirst({ where: { dedupeKey: n.key }, select: { id: true } })) return false;
    await this.create(n, mail);
    return true;
  }

  private async create(n: NewNote, mail = true) {
    const { topic, key, ...d } = n;
    const row = await this.prisma.notification.create({ data: { ...d, kind: topic, dedupeKey: key } });
    if (mail) await this.mailNote(row.id, topic, n.title, n.body, n.link);
  }

  /** An ongoing problem: opened once, mail repeated every `reminderHours` (also covers a first mail that failed). */
  async open(n: NewNote) {
    const s = await this.settings.get();
    if (!s.enabled[n.topic]) return;
    const cur = await this.prisma.notification.findFirst({ where: { dedupeKey: n.key, resolvedAt: null } });
    if (!cur) return this.create(n);
    if (cur.body !== n.body) await this.prisma.notification.update({ where: { id: cur.id }, data: { body: n.body } });
    if (!cur.lastMailedAt || Date.now() - cur.lastMailedAt.getTime() >= s.reminderHours * 3600_000) {
      await this.mailNote(cur.id, n.topic, cur.lastMailedAt ? `Still open: ${n.title}` : n.title, n.body, n.link);
    }
  }

  /** The problem is over: close it and tell the same people (only if they were told about it). */
  async resolve(key: string, title: string, body: string, quiet = false) {
    const cur = await this.prisma.notification.findFirst({ where: { dedupeKey: key, resolvedAt: null } });
    if (!cur) return;
    await this.prisma.notification.update({ where: { id: cur.id }, data: { resolvedAt: new Date() } });
    if (quiet || !cur.lastMailedAt || !this.mail.configured()) return;
    await this.mail.send(cur.kind as Topic, title, mailLayout(title, toHtml(body), { href: cur.link ?? '/', label: 'Open dashboard' })).catch(() => undefined);
  }

  /** One-off alerts whose mail failed (mail server briefly down): try again for two hours. */
  async retryMails() {
    const rows = await this.prisma.notification.findMany({
      where: { lastMailedAt: null, kind: { in: ['sales', 'review', 'feedback'] }, createdAt: { gte: new Date(Date.now() - 2 * 3600_000), lte: new Date(Date.now() - 5 * 60_000) } },
    });
    for (const r of rows) await this.mailNote(r.id, r.kind as Topic, r.title, r.body, r.link ?? '/');
  }

  openIncidents(kind?: string) {
    return this.prisma.notification.findMany({ where: { resolvedAt: null, kind: kind ?? 'sync' }, orderBy: { createdAt: 'desc' } });
  }

  // ---- bell ----
  async listFor(user: RequestUser, take = 30) {
    const since = new Date(Date.now() - 60 * 86_400_000);
    const rows = await this.prisma.notification.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { reads: { where: { userId: user.id } } },
    });
    const mine = rows.filter((r) => can(user, r.perm));
    return {
      unread: mine.filter((r) => !r.reads.length).length,
      items: mine.slice(0, take).map((r) => ({
        id: String(r.id),
        kind: r.kind,
        severity: r.severity,
        title: r.title,
        body: r.body,
        link: r.link,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        read: r.reads.length > 0,
      })),
    };
  }

  async markRead(user: RequestUser) {
    const rows = await this.prisma.notification.findMany({ where: { reads: { none: { userId: user.id } } }, select: { id: true, perm: true } });
    const data = rows.filter((r) => can(user, r.perm)).map((r) => ({ notificationId: r.id, userId: user.id }));
    if (data.length) await this.prisma.notificationRead.createMany({ data, skipDuplicates: true });
    return { ok: true };
  }
}
