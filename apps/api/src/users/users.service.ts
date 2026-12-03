import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { RoleCode } from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';

const userInclude = {
  roles: { include: { role: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts?: { q?: string; activeOnly?: boolean; limit?: number }) {
    const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 200);
    const q = opts?.q?.trim();
    const users = await this.prisma.user.findMany({
      where: {
        ...(opts?.activeOnly ? { isActive: true } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { username: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q } },
              ],
            }
          : {}),
      },
      include: userInclude,
      orderBy: { name: 'asc' },
      take: limit,
    });
    return users.map((u) => this.present(u));
  }

  async listRoles() {
    return this.prisma.role.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
      },
    });
  }

  async get(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: userInclude,
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return this.present(user);
  }

  async create(dto: CreateUserDto, actorId: string) {
    const username = dto.username.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw new ConflictException('Nom d’utilisateur déjà pris');
    }

    const roleCodes = [...new Set(dto.roles)] as RoleCode[];
    const roles = await this.resolveRoles(roleCodes);
    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: dto.name.trim(),
          username,
          email: dto.email?.trim() || null,
          phone: dto.phone?.trim() || null,
          passwordHash,
          roles: {
            create: roles.map((r) => ({ roleId: r.id })),
          },
        },
        include: userInclude,
      });

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: 'USER_CREATE',
          entity: 'User',
          entityId: created.id,
          afterJson: {
            username: created.username,
            roles: roleCodes,
            isActive: created.isActive,
          },
        },
      });

      return created;
    });

    return this.present(user);
  }

  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const before = await this.prisma.user.findUnique({
      where: { id },
      include: userInclude,
    });
    if (!before) throw new NotFoundException('Utilisateur introuvable');

    if (dto.isActive === false) {
      await this.ensureNotLastSuperAdmin(id, before);
    }

    if (dto.roles) {
      const nextRoles = [...new Set(dto.roles)] as RoleCode[];
      if (
        before.roles.some((r) => r.role.code === 'SUPER_ADMIN') &&
        !nextRoles.includes('SUPER_ADMIN')
      ) {
        await this.ensureNotLastSuperAdmin(id, before);
      }
    }

    const roles =
      dto.roles != null
        ? await this.resolveRoles([...new Set(dto.roles)] as RoleCode[])
        : null;

    const passwordHash = dto.password
      ? await bcrypt.hash(dto.password, 10)
      : undefined;

    const user = await this.prisma.$transaction(async (tx) => {
      if (roles) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: roles.map((r) => ({ userId: id, roleId: r.id })),
        });
      }

      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(dto.name != null ? { name: dto.name.trim() } : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim() || null }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone?.trim() || null }
            : {}),
          ...(passwordHash ? { passwordHash } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: userInclude,
      });

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: dto.isActive === false ? 'USER_DEACTIVATE' : 'USER_UPDATE',
          entity: 'User',
          entityId: id,
          beforeJson: {
            username: before.username,
            isActive: before.isActive,
            roles: before.roles.map((r) => r.role.code),
          },
          afterJson: {
            username: updated.username,
            isActive: updated.isActive,
            roles: updated.roles.map((r) => r.role.code),
            passwordChanged: Boolean(passwordHash),
          },
        },
      });

      return updated;
    });

    return this.present(user);
  }

  async deactivate(id: string, actorId: string) {
    return this.update(id, { isActive: false }, actorId);
  }

  private async resolveRoles(codes: RoleCode[]) {
    const roles = await this.prisma.role.findMany({
      where: { code: { in: codes } },
    });
    if (roles.length !== codes.length) {
      const found = new Set(roles.map((r) => r.code));
      const missing = codes.filter((c) => !found.has(c));
      throw new BadRequestException(
        `Rôles inconnus : ${missing.join(', ')}`,
      );
    }
    return roles;
  }

  private async ensureNotLastSuperAdmin(
    userId: string,
    user: {
      roles: Array<{ role: { code: string } }>;
    },
  ) {
    const isSuper = user.roles.some((r) => r.role.code === 'SUPER_ADMIN');
    if (!isSuper) return;

    const otherSupers = await this.prisma.user.count({
      where: {
        id: { not: userId },
        isActive: true,
        roles: { some: { role: { code: 'SUPER_ADMIN' } } },
      },
    });
    if (otherSupers === 0) {
      throw new BadRequestException(
        'Impossible de désactiver ou retirer le dernier Super Admin',
      );
    }
  }

  private present(user: {
    id: string;
    name: string;
    username: string;
    email: string | null;
    phone: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    roles: Array<{ role: { id: string; code: string; name: string } }>;
  }) {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      phone: user.phone,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      roles: user.roles.map((ur) => ({
        id: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
      })),
    };
  }
}
