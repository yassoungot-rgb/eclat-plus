import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: {
    q?: string;
    action?: string;
    entity?: string;
    userId?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const q = opts.q?.trim();

    const where: Prisma.AuditLogWhereInput = {
      ...(opts.action ? { action: opts.action } : {}),
      ...(opts.entity ? { entity: opts.entity } : {}),
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.from || opts.to
        ? {
            createdAt: {
              ...(opts.from ? { gte: new Date(opts.from) } : {}),
              ...(opts.to ? { lte: new Date(opts.to) } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { action: { contains: q, mode: 'insensitive' } },
              { entity: { contains: q, mode: 'insensitive' } },
              { entityId: { contains: q, mode: 'insensitive' } },
              { user: { username: { contains: q, mode: 'insensitive' } } },
              { user: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, username: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total, limit, offset };
  }

  async get(id: string) {
    const row = await this.prisma.auditLog.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, username: true },
        },
      },
    });
    if (!row) throw new NotFoundException('Entrée d’audit introuvable');
    return row;
  }

  /** Actions sensibles fréquemment consultées */
  async meta() {
    const actions = await this.prisma.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
      take: 200,
    });
    const entities = await this.prisma.auditLog.findMany({
      distinct: ['entity'],
      select: { entity: true },
      orderBy: { entity: 'asc' },
      take: 100,
    });
    return {
      actions: actions.map((a) => a.action),
      entities: entities.map((e) => e.entity),
      sensitiveHints: [
        'LOGIN',
        'LOGIN_FAIL',
        'LOGOUT',
        'CLOSE_DAY',
        'STOCK_MOVEMENT',
        'ORDER_CANCEL',
        'REMITTANCE_CONFIRM',
        'USER_CREATE',
        'USER_DEACTIVATE',
        'USER_UPDATE',
      ],
    };
  }
}
