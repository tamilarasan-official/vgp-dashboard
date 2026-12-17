import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { Topic } from './alert-settings.service';
import { LOGO_PNG_BASE64 } from './logo';

const env = (k: string) => process.env[k]?.trim() || '';
export const DASHBOARD_URL = (env('DASHBOARD_URL') || 'https://dashboard.vgpwonderworld.com').replace(/\/$/, '');

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Mail layout that works in Gmail, Outlook and phones (tables, inline styles). `body` is trusted HTML.
 * `preview` is the line mail apps show next to the subject.
 */
export function mailLayout(title: string, body: string, link?: { href: string; label: string }, opts: { preview?: string; kicker?: string } = {}) {
  const preview = opts.preview ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(opts.preview)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef1f6;font-family:Arial,Helvetica,sans-serif;color:#0f172a">${preview}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%">
<tr><td style="background:#0b1f3a;background-image:linear-gradient(135deg,#0b1f3a 0%,#123b6b 60%,#0e7c66 100%);border-radius:18px 18px 0 0;padding:22px 26px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><img src="cid:vgplogo" width="96" height="64" alt="VGP Wonder World" style="display:block;border:0;width:96px;height:64px"></td>
<td style="vertical-align:middle;text-align:right;color:#cfe0f5;font-size:12px;line-height:1.5">${esc(opts.kicker ?? 'Executive Dashboard')}<br><span style="color:#ffffff;font-size:18px;font-weight:700">${esc(title)}</span></td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;padding:24px 26px 8px;font-size:14px;line-height:1.55">${body}
${link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 18px"><tr><td style="background:#f97316;border-radius:999px"><a href="${esc(DASHBOARD_URL + link.href)}" style="display:inline-block;padding:11px 22px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700">${esc(link.label)} &rarr;</a></td></tr></table>` : ''}
</td></tr>
<tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;border-radius:0 0 18px 18px;padding:14px 26px;font-size:11.5px;line-height:1.5;color:#64748b">
VGP Wonder World · Executive Dashboard · <a href="${esc(DASHBOARD_URL)}" style="color:#64748b">${esc(DASHBOARD_URL.replace(/^https?:\/\//, ''))}</a><br>
You get this because the dashboard owner added you under Alerts &amp; Mail. To change or stop these mails, open <a href="${esc(DASHBOARD_URL + '/admin/notifications')}" style="color:#64748b">Alerts &amp; Mail</a> or reply to this mail.
</td></tr>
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
        await tx.sendMail({
          from: { name: 'VGP Dashboard', address: this.sender() },
          to: addr,
          replyTo: this.sender(),
          subject,
          html,
          text,
          // The logo travels inside the mail (no remote images, which spam filters and mail apps distrust).
          attachments: html.includes('cid:vgplogo') ? [{ filename: 'vgp-logo.png', content: Buffer.from(LOGO_PNG_BASE64, 'base64'), cid: 'vgplogo', contentDisposition: 'inline' }] : [],
          // A clear way to stop the mails helps the sender's standing with Gmail and Outlook.
          headers: { 'List-Unsubscribe': `<mailto:${this.sender()}?subject=Stop%20dashboard%20mails>, <${DASHBOARD_URL}/admin/notifications>`, 'X-Entity-Ref-ID': `${topic}-${Date.now()}` },
        });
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
