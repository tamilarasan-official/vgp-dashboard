import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC, PERMS_KEY, RequestUser, verifySession } from './auth.util';
import { OWNER_ROLE } from './permissions';

/**
 * Global guard: every API route needs a valid session token (Authorization: Bearer ...)
 * unless marked @Public(). Role and permissions are read from the database on each request,
 * so changes made by the owner (or a deactivation) apply immediately.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header = String(req.headers.authorization ?? '');
    const session = header.startsWith('Bearer ') ? verifySession(header.slice(7)) : null;
    if (!session) throw new UnauthorizedException('Please log in');

    const user = await this.prisma.appUser.findUnique({
      where: { id: session.id },
      select: { id: true, email: true, name: true, active: true, role: true, sessionVersion: true, roleRef: { select: { name: true, permissions: true } } },
    });
    if (!user?.active) throw new UnauthorizedException('Account disabled');
    if ((session.sv ?? 0) !== user.sessionVersion) throw new UnauthorizedException('Please log in again');

    const me: RequestUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      roleName: user.roleRef.name,
      permissions: user.roleRef.permissions,
      isOwner: user.role === OWNER_ROLE,
    };
    const perms = this.reflector.getAllAndOverride<string[]>(PERMS_KEY, targets);
    if (perms?.length && !me.isOwner && !perms.some((p) => me.permissions.includes(p))) {
      throw new ForbiddenException('Your role does not have access to this');
    }
    req.user = me;
    return true;
  }
}
