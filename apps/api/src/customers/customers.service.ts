import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: { q?: string; phone?: string; limit?: number }) {
    const take = Math.min(params?.limit ?? 100, 500);
    const where: Prisma.CustomerWhereInput = {};

    if (params?.phone?.trim()) {
      const phone = params.phone.trim();
      where.OR = [
        { phone: { contains: phone } },
        { phone2: { contains: phone } },
      ];
    } else if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { phone2: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.customer.findMany({
      where,
      orderBy: { name: 'asc' },
      take,
      include: { _count: { select: { orders: true } } },
    });
  }

  async get(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        _count: { select: { orders: true } },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            number: true,
            status: true,
            paymentStatus: true,
            total: true,
            source: true,
            createdAt: true,
          },
        },
      },
    });
    if (!customer) throw new NotFoundException('Client introuvable');
    return customer;
  }

  async create(dto: CreateCustomerDto, userId: string) {
    const customer = await this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        phone: dto.phone?.trim() || null,
        phone2: dto.phone2?.trim() || null,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        city: dto.city?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CUSTOMER_CREATE',
        entity: 'Customer',
        entityId: customer.id,
        afterJson: customer as object,
      },
    });

    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto, userId: string) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Client introuvable');

    const customer = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.phone !== undefined
          ? { phone: dto.phone?.trim() || null }
          : {}),
        ...(dto.phone2 !== undefined
          ? { phone2: dto.phone2?.trim() || null }
          : {}),
        ...(dto.email !== undefined
          ? { email: dto.email?.trim() || null }
          : {}),
        ...(dto.address !== undefined
          ? { address: dto.address?.trim() || null }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city?.trim() || null } : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CUSTOMER_UPDATE',
        entity: 'Customer',
        entityId: customer.id,
        beforeJson: existing as object,
        afterJson: customer as object,
      },
    });

    return customer;
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.customer.findUnique({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });
    if (!existing) throw new NotFoundException('Client introuvable');

    // Soft-ish: refuse delete if orders exist — keep referential integrity simple
    if (existing._count.orders > 0) {
      // Keep client; clear PII-ish notes only via update path. Hard delete blocked.
      await this.prisma.customer.update({
        where: { id },
        data: {
          notes: existing.notes
            ? `${existing.notes}\n[Archivé]`
            : '[Archivé]',
        },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'CUSTOMER_ARCHIVE',
          entity: 'Customer',
          entityId: id,
          beforeJson: { name: existing.name },
        },
      });
      return { id, archived: true };
    }

    await this.prisma.customer.delete({ where: { id } });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CUSTOMER_DELETE',
        entity: 'Customer',
        entityId: id,
        beforeJson: existing as object,
      },
    });
    return { id, deleted: true };
  }
}
