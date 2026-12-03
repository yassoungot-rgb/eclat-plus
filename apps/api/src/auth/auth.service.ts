import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { AuthUserDto, RoleCode } from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';

export type JwtPayload = {
  sub: string;
  username: string;
  roles: string[];
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(
    dto: LoginDto,
    meta?: { ip?: string; userAgent?: string },
  ) {
    const username = dto.username.trim();
    const user = await this.prisma.user.findUnique({
      where: { username },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    const deny = async (reason: string) => {
      await this.prisma.auditLog.create({
        data: {
          userId: user?.id ?? null,
          action: 'LOGIN_FAIL',
          entity: 'User',
          entityId: user?.id ?? null,
          afterJson: { username, reason },
          ip: meta?.ip,
          userAgent: meta?.userAgent,
        },
      });
      throw new UnauthorizedException('Identifiants invalides');
    };

    if (!user || !user.isActive) {
      await deny(!user ? 'unknown_user' : 'inactive');
    }

    const ok = await bcrypt.compare(dto.password, user!.passwordHash);
    if (!ok) {
      await deny('bad_password');
    }

    const authUser = this.toAuthUser(user!);
    const payload: JwtPayload = {
      sub: user!.id,
      username: user!.username,
      roles: authUser.roles,
    };

    const accessToken = await this.jwt.signAsync(payload);

    await this.prisma.auditLog.create({
      data: {
        userId: user!.id,
        action: 'LOGIN',
        entity: 'User',
        entityId: user!.id,
        afterJson: { username: user!.username },
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      },
    });

    return { accessToken, user: authUser };
  }

  async me(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Session invalide');
    }

    return this.toAuthUser(user);
  }

  async logout(userId: string) {
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'LOGOUT',
        entity: 'User',
        entityId: userId,
      },
    });
    return { ok: true };
  }

  private toAuthUser(user: {
    id: string;
    name: string;
    username: string;
    email: string | null;
    roles: Array<{
      role: {
        code: string;
        permissions: Array<{ permission: { code: string } }>;
      };
    }>;
  }): AuthUserDto {
    const roles = user.roles.map((ur) => ur.role.code as RoleCode);
    const permissions = [
      ...new Set(
        user.roles.flatMap((ur) =>
          ur.role.permissions.map((rp) => rp.permission.code),
        ),
      ),
    ];

    return {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      roles,
      permissions,
    };
  }
}
