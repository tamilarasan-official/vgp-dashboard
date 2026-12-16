import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { Topic } from './alert-settings.service';

const env = (k: string) => process.env[k]?.trim() || '';
export const DASHBOARD_URL = (env('DASHBOARD_URL') || 'https://dashboard.vgpwonderworld.com').replace(/\/$/, '');

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Simple, light mail layout that works in Gmail and Outlook (inline styles, tables). `body` is trusted HTML. */
export function mailLayout(title: string, body: string, link?: { href: string; label: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#111827;color:#ffffff;padding:16px 24px;font-size:13px">VGP Wonder World · Executive Dashboard</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 14px;font-size:20px;font-weight:600">${esc(title)}</h1>
<div style="font-size:14px;line-height:1.55">${body}</div>
${link ? `<p style="margin:22px 0 0"><a href="${esc(DASHBOARD_URL + link.href)}" style="display:inline-block;background:#f97316;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:600">${esc(link.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #e5e7eb;font-size:11.5px;color:#6b7280">You get this mail because the dashboard owner added you under Alerts &amp; Mail. Ask them to change or stop it. Confidential – please do not forward.</td></tr>
</table></td></tr></table></body></html>`;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private transport: Transporter | null = null;

  constructor(private readonly prisma: PrismaService) {}

  configured() {
    return !!(env('SMTP_USER') && env('SMTP_PASSWORD'));
  }
  sender() {
    return env('MAIL_FROM') || env('SMTP_USER');
  }

  private tx() {
    const port = Number(env('SMTP_PORT') || 465);
    this.transport ??= createTransport({
      host: env('SMTP_HOST') || 'smtp.gmail.com',
      port,
      secure: port === 465,
      // On any other port the connection must switch to TLS before the password is sent (tests may switch this off).
      requireTLS: port !== 465 && env('SMTP_ALLOW_PLAIN') !== 'true',
      auth: { user: env('SMTP_USER'), pass: env('SMTP_PASSWORD').replace(/\s+/g, '') },
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 30_000,
    });
    return this.transport;
  }

  /** Send to everyone who chose this topic. Returns how many people it went to; throws if sending failed. */
  async send(topic: Topic, subject: string, html: string): Promise<number> {
    const people = await this.prisma.mailRecipient.findMany({ where: { active: true, topics: { has: topic } } });
    if (!people.length) return 0;
    return this.deliver(topic, people.map((p) => p.email), subject, html);
  }

  async deliver(topic: string, to: string[], subject: string, html: string): Promise<number> {
    const log = (status: string, error?: string) =>
      this.prisma.mailLog.create({ data: { topic, subject: subject.slice(0, 200), recipients: to.length, status, error: error?.slice(0, 300) } });
    if (!this.configured()) {
      await log('failed', 'Mail is not set up (SMTP_USER / SMTP_PASSWORD missing)');
      throw new Error('Mail is not set up yet');
    }
    try {
      // One mail per person, addressed to them (no Bcc-to-self: spam filters dislike it, and
      // recipients still do not see each other's addresses).
      const text = html.replace(/<(style|head)[\s\S]*?<\/\1>/g, '').replace(/<\/(p|tr|h1|li|div)>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
      const tx = this.tx();
      for (const addr of to) {
        await tx.sendMail({ from: { name: 'VGP Dashboard', address: this.sender() }, to: addr, replyTo: this.sender(), subject, html, text });
      }
      await log('sent');
      return to.length;
    } catch (e) {
      const msg = (e as Error).message;
      this.logger.error(`"${subject}" not sent: ${msg}`);
      await log('failed', msg);
      throw e;
    }
  }

  async recentLog() {
    const rows = await this.prisma.mailLog.findMany({ orderBy: { id: 'desc' }, take: 30 });
    return rows.map(({ id, ...r }) => ({ id: String(id), ...r }));
  }
}
