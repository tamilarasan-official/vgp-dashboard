import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { toString as qrSvg } from 'qrcode';
import { AuditService } from '../core/audit.service';
import { seal, unseal } from '../common/secret-box';
import { PrismaService } from '../prisma/prisma.service';
import { clientIp, hashPassword, Public, RequestUser, SessionUser, signChallenge, signSession, verifyChallenge, verifyPassword } from './auth.util';
import { matchTotp, newTotpSecret } from './totp';

/* In-memory throttles (15-minute window): failed attempts per login, per user's code, and per address. */
const WINDOW = 15 * 60_000;
const failures = new Map<string, { count: number; until: number }>();
const blocked = (key: string, max: number) => {
  const f = failures.get(key);
  return !!f && Date.now() < f.until && f.count >= max;
};
const fail = (key: string) => {
  const f = failures.get(key);
  const cur = f && Date.now() < f.until ? f : { count: 0, until: Date.now() + WINDOW };
  failures.set(key, { count: cur.count + 1, until: cur.until });
  if (failures.size > 5000) for (const [k, v] of failures) if (Date.now() >= v.until) failures.delete(k);
};
/** Behind some proxies every visitor arrives with the same internal address: do not lock everyone out together. */
const isPublicIp = (ip?: string) => !!ip && !/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1|::ffff:|f[cd])/i.test(ip);
const PER_LOGIN = 10;
const PER_IP = 60;

/** Last code step used per user, so one code cannot be used twice. */
const usedSteps = new Map<number, number>();
const codeHash = (c: string) => createHash('sha256').update(c.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

type Req_ = { user: RequestUser; headers: Record<string, unknown> };
type DbUser = { id: number; email: string; name: string; sessionVersion: number };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async startSession(u: DbUser, ip?: string) {
    await this.prisma.appUser.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log(u, 'Signed in', undefined, ip);
    const user: SessionUser = { id: u.id, email: u.email, name: u.name, sv: u.sessionVersion };
    return { ...signSession(user), user };
  }

  /** POST /api/auth/login { email, password } -> { token, expiresAt, user }, or { challenge } when a code is needed. */
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email?: string; password?: string }, @Req() req: Req_) {
    const email = String(body?.email ?? '').trim().toLowerCase();
    const ip = clientIp(req);
    const ipKey = `ip:${ip ?? '-'}`;
    const key = `login:${email}`;
    if (blocked(key, PER_LOGIN) || (isPublicIp(ip) && blocked(ipKey, PER_IP))) throw new UnauthorizedException('Too many attempts. Try again in 15 minutes.');

    const user = email ? await this.prisma.appUser.findUnique({ where: { email } }) : null;
    // Always check a hash, so the answer takes the same time whether or not the email exists.
    const ok = verifyPassword(String(body?.password ?? ''), user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.active || !ok) {
      fail(key);
      if (isPublicIp(ip)) fail(ipKey);
      await this.audit.log(user, 'Sign-in failed', email.slice(0, 100), ip);
      throw new UnauthorizedException('Wrong email or password');
    }
    if (user.totpEnabled) return { challenge: signChallenge(user.id) };
    failures.delete(key);
    return this.startSession(user, ip);
  }

  /** POST /api/auth/login/code { challenge, code } - second step: authenticator code or a recovery code. */
  @Public()
  @Post('login/code')
  @HttpCode(200)
  async loginCode(@Body() body: { challenge?: string; code?: string }, @Req() req: Req_) {
    const id = verifyChallenge(String(body?.challenge ?? ''));
    const user = id ? await this.prisma.appUser.findUnique({ where: { id } }) : null;
    if (!user?.active || !user.totpEnabled || !user.totpSecret) throw new UnauthorizedException('Please sign in again');
    const ip = clientIp(req);
    const key = `code:${user.id}`;
    if (blocked(key, PER_LOGIN)) throw new UnauthorizedException('Too many attempts. Try again in 15 minutes.');

    const code = String(body?.code ?? '').trim();
    const step = matchTotp(unseal('totp', user.totpSecret), code.replace(/\s/g, ''));
    let ok = step != null && step > (usedSteps.get(user.id) ?? 0);
    if (ok) usedSteps.set(user.id, step!);
    else if (code.length >= 10) {
      const h = codeHash(code);
      // Conditional update, so one recovery code cannot be used by two requests at once.
      const used = await this.prisma.appUser.updateMany({
        where: { id: user.id, recoveryCodes: { has: h } },
        data: { recoveryCodes: user.recoveryCodes.filter((c) => c !== h) },
      });
      ok = used.count === 1;
      if (ok) await this.audit.log(user, 'Used a recovery code', undefined, ip);
    }
    if (!ok) {
      fail(key);
      await this.audit.log(user, 'Sign-in failed', 'Wrong code', ip);
      throw new UnauthorizedException('Wrong code. Use the newest code from your app.');
    }
    failures.delete(key);
    failures.delete(`login:${user.email}`);
    return this.startSession(user, ip);
  }

  /** GET /api/auth/me - the logged-in user with role and permissions. */
  @Get('me')
  me(@Req() req: Req_) {
    return req.user;
  }

  // ---------- my account ----------
  @Get('account')
  async account(@Req() req: Req_) {
    const u = await this.prisma.appUser.findUniqueOrThrow({ where: { id: req.user.id } });
    return { email: u.email, name: u.name, totpEnabled: u.totpEnabled, recoveryCodesLeft: u.recoveryCodes.length };
  }

  private async checkPassword(req: Req_, password: unknown) {
    const key = `confirm:${req.user.id}`;
    if (blocked(key, PER_LOGIN)) throw new BadRequestException('Too many attempts. Try again in 15 minutes.');
    const u = await this.prisma.appUser.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!verifyPassword(String(password ?? ''), u.passwordHash)) {
      fail(key);
      throw new BadRequestException('Your current password is not correct');
    }
    failures.delete(key);
    return u;
  }

  /** Change my password. Other devices are signed out; this one gets a new session. */
  @Post('password')
  async changePassword(@Body() b: { current?: string; next?: string }, @Req() req: Req_) {
    const next = String(b?.next ?? '');
    const u = await this.checkPassword(req, b?.current);
    if (next.length < 10) throw new BadRequestException('The new password must be at least 10 characters');
    if (next === b.current) throw new BadRequestException('Choose a password different from the current one');
    const saved = await this.prisma.appUser.update({ where: { id: u.id }, data: { passwordHash: hashPassword(next), sessionVersion: { increment: 1 } } });
    await this.audit.log(req.user, 'Changed own password', undefined, clientIp(req));
    return signSession({ id: saved.id, email: saved.email, name: saved.name, sv: saved.sessionVersion });
  }

  /** Step 1 of switching on two-step login: a new secret as QR code (not active until a code is confirmed). */
  @Post('2fa/setup')
  async setup2fa(@Body() b: { password?: string }, @Req() req: Req_) {
    const u = await this.checkPassword(req, b?.password);
    if (u.totpEnabled) throw new BadRequestException('Two-step login is already on');
    const secret = newTotpSecret();
    await this.prisma.appUser.update({ where: { id: u.id }, data: { totpSecret: seal('totp', secret) } });
    const uri = `otpauth://totp/${encodeURIComponent(`VGP Dashboard:${u.email}`)}?secret=${secret}&issuer=${encodeURIComponent('VGP Dashboard')}`;
    return { secret, qr: await qrSvg(uri, { type: 'svg', margin: 2 }) };
  }

  @Post('2fa/enable')
  async enable2fa(@Body() b: { code?: string }, @Req() req: Req_) {
    const u = await this.prisma.appUser.findUniqueOrThrow({ where: { id: req.user.id } });
    if (u.totpEnabled || !u.totpSecret) throw new BadRequestException('Start the set-up again');
    const key = `enable:${u.id}`;
    if (blocked(key, PER_LOGIN)) throw new BadRequestException('Too many attempts. Try again in 15 minutes.');
    if (matchTotp(unseal('totp', u.totpSecret), String(b?.code ?? '').replace(/\s/g, '')) == null) {
      fail(key);
      throw new BadRequestException('That code is not right. Use the newest code from your app.');
    }
    const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex').toUpperCase().replace(/(.{5})/, '$1-'));
    await this.prisma.appUser.update({ where: { id: u.id }, data: { totpEnabled: true, recoveryCodes: codes.map(codeHash) } });
    await this.audit.log(req.user, 'Switched on two-step login', undefined, clientIp(req));
    return { recoveryCodes: codes };
  }

  @Post('2fa/disable')
  async disable2fa(@Body() b: { password?: string }, @Req() req: Req_) {
    const u = await this.checkPassword(req, b?.password);
    await this.prisma.appUser.update({ where: { id: u.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: [] } });
    await this.audit.log(req.user, 'Switched off two-step login', undefined, clientIp(req));
    return { ok: true };
  }
}
