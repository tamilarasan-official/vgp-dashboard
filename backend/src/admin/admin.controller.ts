import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { clientIp, hashPassword, Perm, RequestUser } from '../auth/auth.util';
import { AuditService } from '../core/audit.service';
import { OWNER_ROLE, PERMISSION_KEYS, PERMISSIONS } from '../auth/permissions';

type Req_ = { user: RequestUser; headers: Record<string, unknown> };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanPerms(list: unknown): string[] {
  if (!Array.isArray(list)) throw new BadRequestException('permissions must be a list');
  return [...new Set(list.map(String).filter((p) => PERMISSION_KEYS.includes(p)))];
}
function newPassword() {
  return randomBytes(12).toString('base64url');
}
function checkPassword(p: string) {
  if (p.length < 10) throw new BadRequestException('Password must be at least 10 characters');
  return p;
}

/** Users & roles. Needs the "users" permission; only the owner can grant or change the owner role. */
@Controller('admin')
@Perm('users')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Activity log: sign-ins, uploads, access and settings changes. */
  @Get('activity')
  activity() {
    return this.audit.recent();
  }

  @Get('permissions')
  permissions() {
    return PERMISSIONS;
  }

  // ---------- roles ----------
  @Get('roles')
  async roles() {
    const roles = await this.prisma.appRole.findMany({ orderBy: [{ system: 'desc' }, { id: 'asc' }], include: { _count: { select: { users: true } } } });
    return roles.map((r) => ({
      code: r.code,
      name: r.name,
      description: r.description,
      permissions: r.code === OWNER_ROLE ? PERMISSION_KEYS : r.permissions,
      system: r.system,
      users: r._count.users,
    }));
  }

  @Post('roles')
  async createRole(@Body() b: { name?: string; description?: string; permissions?: string[] }, @Req() req: Req_) {
    const perms = cleanPerms(b?.permissions ?? []);
    if (!req.user.isOwner && !perms.every((p) => req.user.permissions.includes(p))) throw new ForbiddenException('You can only give permissions that you have yourself');
    const name = String(b?.name ?? '').trim();
    if (name.length < 2) throw new BadRequestException('Role name is required');
    let code = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'role';
    if (await this.prisma.appRole.findUnique({ where: { code } })) code = `${code}_${Date.now().toString(36).slice(-4)}`;
    await this.audit.log(req.user, 'Created role', `${name}: ${perms.join(', ')}`, clientIp(req));
    return this.prisma.appRole.create({ data: { code, name, description: b.description?.trim() || null, permissions: perms } });
  }

  @Put('roles/:code')
  async updateRole(@Param('code') code: string, @Body() b: { name?: string; description?: string; permissions?: string[] }, @Req() req: Req_) {
    const role = await this.prisma.appRole.findUnique({ where: { code } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.system) throw new ForbiddenException('The owner role always has full access and cannot be changed');
    if (b.permissions && !req.user.isOwner && !cleanPerms(b.permissions).every((p) => req.user.permissions.includes(p))) {
      throw new ForbiddenException('You can only give permissions that you have yourself');
    }
    await this.audit.log(req.user, 'Changed role', `${role.name}${b.permissions ? `: ${cleanPerms(b.permissions).join(', ')}` : ''}`, clientIp(req));
    return this.prisma.appRole.update({
      where: { code },
      data: {
        name: b.name?.trim() || role.name,
        description: b.description === undefined ? role.description : b.description.trim() || null,
        permissions: b.permissions ? cleanPerms(b.permissions) : role.permissions,
      },
    });
  }

  @Delete('roles/:code')
  async deleteRole(@Param('code') code: string, @Req() req: Req_) {
    const role = await this.prisma.appRole.findUnique({ where: { code }, include: { _count: { select: { users: true } } } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.system) throw new ForbiddenException('The owner role cannot be deleted');
    if (role._count.users) throw new BadRequestException(`Move the ${role._count.users} user(s) to another role first`);
    await this.prisma.appRole.delete({ where: { code } });
    await this.audit.log(req.user, 'Deleted role', role.name, clientIp(req));
    return { ok: true };
  }

  // ---------- users ----------
  @Get('users')
  users() {
    return this.prisma.appUser.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      select: { id: true, email: true, name: true, role: true, active: true, createdAt: true, lastLoginAt: true, totpEnabled: true, roleRef: { select: { name: true } } },
    });
  }

  @Post('users')
  async createUser(@Body() b: { email?: string; name?: string; role?: string; password?: string }, @Req() req: Req_) {
    const email = String(b?.email ?? '').trim().toLowerCase();
    const name = String(b?.name ?? '').trim();
    if (!EMAIL.test(email)) throw new BadRequestException('Enter a valid email');
    if (!name) throw new BadRequestException('Name is required');
    await this.assertRoleAllowed(String(b.role ?? ''), req.user);
    if (await this.prisma.appUser.findUnique({ where: { email } })) throw new BadRequestException('A user with this email already exists');
    const password = b.password ? checkPassword(b.password) : newPassword();
    const user = await this.prisma.appUser.create({ data: { email, name, role: String(b.role), passwordHash: hashPassword(password) } });
    await this.audit.log(req.user, 'Added user', `${email} (${user.role})`, clientIp(req));
    return { id: user.id, email, password: b.password ? undefined : password };
  }

  @Put('users/:id')
  async updateUser(@Param('id', ParseIntPipe) id: number, @Body() b: { name?: string; role?: string; active?: boolean }, @Req() req: Req_) {
    const user = await this.prisma.appUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === OWNER_ROLE && !req.user.isOwner) throw new ForbiddenException('Only the owner can change an owner account');
    if (b.role && b.role !== user.role) await this.assertRoleAllowed(b.role, req.user);
    const losingOwner = user.role === OWNER_ROLE && ((b.role && b.role !== OWNER_ROLE) || b.active === false);
    if (losingOwner && (await this.prisma.appUser.count({ where: { role: OWNER_ROLE, active: true } })) <= 1) {
      throw new BadRequestException('There must always be at least one active owner');
    }
    if (id === req.user.id && b.active === false) throw new BadRequestException('You cannot deactivate yourself');
    await this.prisma.appUser.update({
      where: { id },
      data: { name: b.name?.trim() || undefined, role: b.role || undefined, active: typeof b.active === 'boolean' ? b.active : undefined },
    });
    const changes = [b.role && b.role !== user.role ? `role ${user.role} → ${b.role}` : '', typeof b.active === 'boolean' ? (b.active ? 'activated' : 'deactivated') : ''].filter(Boolean);
    if (changes.length) await this.audit.log(req.user, 'Changed user', `${user.email}: ${changes.join(', ')}`, clientIp(req));
    return { ok: true };
  }

  @Post('users/:id/reset-password')
  async resetPassword(@Param('id', ParseIntPipe) id: number, @Body() b: { password?: string }, @Req() req: Req_) {
    const user = await this.prisma.appUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === OWNER_ROLE && !req.user.isOwner) throw new ForbiddenException('Only the owner can reset an owner password');
    const password = b?.password ? checkPassword(b.password) : newPassword();
    await this.prisma.appUser.update({ where: { id }, data: { passwordHash: hashPassword(password), sessionVersion: { increment: 1 } } });
    await this.audit.log(req.user, 'Reset password', user.email, clientIp(req));
    return { ok: true, password: b?.password ? undefined : password };
  }

  /** For someone who lost their phone and recovery codes. Also signs them out everywhere. */
  @Post('users/:id/reset-2fa')
  async reset2fa(@Param('id', ParseIntPipe) id: number, @Req() req: Req_) {
    const user = await this.prisma.appUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === OWNER_ROLE && !req.user.isOwner) throw new ForbiddenException('Only the owner can change an owner account');
    if (id === req.user.id) throw new BadRequestException('Use My account to change your own two-step login');
    await this.prisma.appUser.update({ where: { id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: [], sessionVersion: { increment: 1 } } });
    await this.audit.log(req.user, 'Removed two-step login', user.email, clientIp(req));
    return { ok: true };
  }

  private async assertRoleAllowed(code: string, me: RequestUser) {
    const role = await this.prisma.appRole.findUnique({ where: { code } });
    if (!role) throw new BadRequestException('Choose a valid role');
    if (code === OWNER_ROLE && !me.isOwner) throw new ForbiddenException('Only the owner can make another owner');
    if (!me.isOwner && !role.permissions.every((p) => me.permissions.includes(p))) {
      throw new ForbiddenException('You cannot give a role with more access than your own');
    }
  }
}
