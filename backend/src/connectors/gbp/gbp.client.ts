import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

/*
 * Google Business Profile APIs (read-only use, scope business.manage).
 * One VGP Google account signs in once from the dashboard; its refresh token is kept encrypted.
 * Accounts: Account Management API v1. Locations: Business Information API v1.
 * Reviews: Business Profile Reviews API v1alpha, falling back to My Business v4 if that one is not enabled.
 */

const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const gbpConfigured = () => !!(process.env.GOOGLE_BUSINESS_CLIENT_ID && process.env.GOOGLE_BUSINESS_CLIENT_SECRET && process.env.GOOGLE_BUSINESS_REDIRECT_URI);

export type GbpReviewIn = { reviewId: string; starRating: number; comment: string | null; createTime: string; updateTime: string; replyComment: string | null; replyTime: string | null };

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
const key = () => createHash('sha256').update(`gbp:${process.env.SESSION_SECRET ?? ''}`).digest();

function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
function decrypt(blob: string) {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

@Injectable()
export class GbpClient {
  private readonly logger = new Logger(GbpClient.name);
  private access: { token: string; until: number } | null = null;
  /** Until when to skip v1alpha after it failed; it is tried again after that (Google can grant it later). */
  private v4Until = 0;

  constructor(private readonly prisma: PrismaService) {}

  // ---------------- sign-in ----------------

  private sign(payload: string) {
    return createHmac('sha256', `gbp-state:${process.env.SESSION_SECRET ?? ''}`).update(payload).digest('base64url');
  }

  /** Google consent URL. `state` ties the callback to this user and expires after 15 minutes. */
  authUrl(userId: number) {
    if (!gbpConfigured()) throw new BadRequestException('Google Business Profile is not configured (GOOGLE_BUSINESS_* env)');
    const payload = `${userId}.${Date.now()}.${randomBytes(8).toString('hex')}`;
    const state = `${payload}.${this.sign(payload)}`;
    const q = new URLSearchParams({
      client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID!,
      redirect_uri: process.env.GOOGLE_BUSINESS_REDIRECT_URI!,
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
  }

  /** Exchange the code from Google's redirect and keep the refresh token. */
  async connect(userId: number, code: string, state: string) {
    const parts = String(state ?? '').split('.');
    const payload = parts.slice(0, 3).join('.');
    const sig = Buffer.from(parts[3] ?? '');
    const want = Buffer.from(this.sign(payload));
    if (parts.length !== 4 || sig.length !== want.length || !timingSafeEqual(sig, want) || Number(parts[0]) !== userId || Date.now() - Number(parts[1]) > 15 * 60_000) {
      throw new BadRequestException('The Google sign-in link expired or is invalid. Please try Connect again.');
    }
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID!,
        client_secret: process.env.GOOGLE_BUSINESS_CLIENT_SECRET!,
        redirect_uri: process.env.GOOGLE_BUSINESS_REDIRECT_URI!,
        grant_type: 'authorization_code',
      }),
    });
    const j = (await r.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; expires_in?: number; scope?: string; error_description?: string };
    if (!r.ok) throw new BadRequestException(`Google sign-in failed: ${j.error_description ?? r.status}`);
    if (!j.refresh_token) throw new BadRequestException('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.');
    if (!String(j.scope ?? '').includes('business.manage')) throw new BadRequestException('The Business Profile permission was not granted. Please tick it on the Google consent screen.');
    await this.prisma.gbpConnection.upsert({
      where: { id: 1 },
      create: { id: 1, refreshToken: encrypt(j.refresh_token), scope: j.scope ?? null, connectedBy: userId },
      update: { refreshToken: encrypt(j.refresh_token), scope: j.scope ?? null, connectedBy: userId, connectedAt: new Date() },
    });
    this.access = j.access_token ? { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 } : null;
  }

  async connected() {
    return !!(await this.prisma.gbpConnection.findUnique({ where: { id: 1 }, select: { id: true } }));
  }

  async disconnect() {
    await this.prisma.gbpConnection.deleteMany({});
    this.access = null;
  }

  private async token() {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const c = await this.prisma.gbpConnection.findUnique({ where: { id: 1 } });
    if (!c) throw new Error('Google Business Profile is not connected yet');
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID!, client_secret: process.env.GOOGLE_BUSINESS_CLIENT_SECRET!, refresh_token: decrypt(c.refreshToken), grant_type: 'refresh_token' }),
    });
    const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (!r.ok || !j.access_token) throw new Error(`Google token refresh failed (${j.error ?? r.status}) - connect Google again on the Reviews page`);
    this.access = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 };
    return this.access.token;
  }

  private async get<T>(url: string): Promise<T> {
    const r = await fetch(url, { headers: { authorization: `Bearer ${await this.token()}`, accept: 'application/json' } });
    if (!r.ok) {
      const body = (await r.text()).slice(0, 300);
      const e = new Error(`Google API ${r.status} ${url.split('?')[0].replace(/^https:\/\//, '')}: ${body}`) as Error & { status?: number };
      e.status = r.status;
      throw e;
    }
    return (await r.json()) as T;
  }

  // ---------------- data ----------------

  async accounts(): Promise<{ name: string; accountName?: string; type?: string }[]> {
    const out: { name: string; accountName?: string; type?: string }[] = [];
    let page = '';
    do {
      const j = await this.get<{ accounts?: { name: string; accountName?: string; type?: string }[]; nextPageToken?: string }>(
        `https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20${page ? `&pageToken=${page}` : ''}`,
      );
      out.push(...(j.accounts ?? []));
      page = j.nextPageToken ?? '';
    } while (page);
    return out;
  }

  async locations(account: string): Promise<{ name: string; title: string; city: string | null; verified: boolean }[]> {
    const out: { name: string; title: string; city: string | null; verified: boolean }[] = [];
    let page = '';
    do {
      const j = await this.get<{ locations?: { name: string; title?: string; storefrontAddress?: { locality?: string }; metadata?: { hasVoiceOfMerchant?: boolean } }[]; nextPageToken?: string }>(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?readMask=name,title,storefrontAddress,metadata&pageSize=100${page ? `&pageToken=${page}` : ''}`,
      );
      for (const l of j.locations ?? []) out.push({ name: l.name, title: l.title ?? l.name, city: l.storefrontAddress?.locality ?? null, verified: l.metadata?.hasVoiceOfMerchant !== false });
      page = j.nextPageToken ?? '';
    } while (page);
    return out;
  }

  /**
   * Reviews of one location, newest update first. Stops once reviews are older than `since`
   * (incremental sync). Returns the reviews plus the location's total and average if known.
   */
  async reviews(account: string, location: string, since: Date | null): Promise<{ reviews: GbpReviewIn[]; total: number | null; average: number | null }> {
    try {
      return Date.now() >= this.v4Until ? await this.reviewsV1(location, since) : await this.reviewsV4(account, location, since);
    } catch (e) {
      const status = (e as { status?: number }).status;
      // 429 here is a zero "requests per minute" quota (v1alpha not granted to this project), not a burst.
      if (Date.now() >= this.v4Until && (status === 403 || status === 404 || status === 429)) {
        this.logger.warn(`Reviews API v1alpha unavailable (${status}); using My Business v4`);
        this.v4Until = Date.now() + 30 * 60_000;
        return this.reviewsV4(account, location, since);
      }
      throw e;
    }
  }

  private async reviewsV1(location: string, since: Date | null) {
    const base = 'https://businessprofilereviews.googleapis.com/v1alpha';
    const summary = await this.get<{ averageRating?: number; reviewCount?: number }>(`${base}/${location}/reviewSummary`);
    const reviews: GbpReviewIn[] = [];
    let page = '';
    do {
      const j = await this.get<{ reviews?: any[]; nextPageToken?: string }>(`${base}/${location}/reviews?pageSize=50&orderBy=${encodeURIComponent('updateTime desc')}${page ? `&pageToken=${page}` : ''}`);
      let older = false;
      for (const r of j.reviews ?? []) {
        if (since && new Date(r.updateTime) < since) older = true;
        reviews.push(this.map(r, Number(r.starRating) || STARS[r.starRating] || 0));
      }
      page = older ? '' : (j.nextPageToken ?? '');
    } while (page);
    return { reviews, total: summary.reviewCount ?? null, average: summary.averageRating ?? null };
  }

  private async reviewsV4(account: string, location: string, since: Date | null) {
    const locId = location.split('/').pop();
    const reviews: GbpReviewIn[] = [];
    let total: number | null = null;
    let average: number | null = null;
    let page = '';
    do {
      const j = await this.get<{ reviews?: any[]; nextPageToken?: string; totalReviewCount?: number; averageRating?: number }>(
        `https://mybusiness.googleapis.com/v4/${account}/locations/${locId}/reviews?pageSize=50&orderBy=${encodeURIComponent('updateTime desc')}${page ? `&pageToken=${page}` : ''}`,
      );
      total = j.totalReviewCount ?? total;
      average = j.averageRating ?? average;
      let older = false;
      for (const r of j.reviews ?? []) {
        if (since && new Date(r.updateTime) < since) older = true;
        reviews.push(this.map(r, STARS[r.starRating] ?? 0));
      }
      page = older ? '' : (j.nextPageToken ?? '');
    } while (page);
    return { reviews, total, average };
  }

  /** Reviewer name and photo are deliberately dropped. */
  private map(r: any, stars: number): GbpReviewIn {
    return {
      reviewId: String(r.reviewId ?? String(r.name).split('/').pop()),
      starRating: stars,
      comment: r.comment ? String(r.comment).slice(0, 5000) : null,
      createTime: r.createTime,
      updateTime: r.updateTime ?? r.createTime,
      replyComment: r.reviewReply?.comment ? String(r.reviewReply.comment).slice(0, 5000) : null,
      replyTime: r.reviewReply?.updateTime ?? null,
    };
  }
}
