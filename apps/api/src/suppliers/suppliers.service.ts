import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: { q?: string; activeOnly?: boolean; limit?: number }) {
    const take = Math.min(params?.limit ?? 100, 500);
    const where: Prisma.SupplierWhereInput = {};
    if (params?.activeOnly) where.isActive = true;
    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const suppliers = await this.prisma.supplier.findMany({
      where,
      orderBy: { name: 'asc' },
      take,
      include: {
        _count: { select: { purchases: true, products: true } },
        purchases: {
          select: { totalCost: true, amountPaid: true, status: true },
        },
      },
    });

    return suppliers.map((s) => {
      const open = s.purchases.filter((p) => p.status !== 'CANCELLED');
      const debt = open.reduce(
        (sum, p) => sum + Math.max(0, p.totalCost - p.amountPaid),
        0,
      );
      const { purchases: _p, ...rest } = s;
      return { ...rest, debtTotal: debt };
    });
  }

  async get(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        _count: { select: { purchases: true, products: true } },
        purchases: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          include: {
            items: {
              include: {
                product: { select: { id: true, sku: true, name: true } },
              },
            },
            createdBy: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });
    if (!supplier) throw new NotFoundException('Fournisseur introuvable');

    const open = supplier.purchases.filter((p) => p.status !== 'CANCELLED');
    const debtTotal = open.reduce(
      (sum, p) => sum + Math.max(0, p.totalCost - p.amountPaid),
      0,
    );

    return {
      ...supplier,
      debtTotal,
      purchases: supplier.purchases.map((p) => ({
        ...p,
        amountDue: Math.max(0, p.totalCost - p.amountPaid),
      })),
    };
  }

  async create(dto: CreateSupplierDto, userId: string) {
    const supplier = await this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'SUPPLIER_CREATE',
        entity: 'Supplier',
        entityId: supplier.id,
        afterJson: supplier as object,
      },
    });

    return { ...supplier, debtTotal: 0 };
  }

  async update(id: string, dto: UpdateSupplierDto, userId: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Fournisseur introuvable');

    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.phone !== undefined
          ? { phone: dto.phone?.trim() || null }
          : {}),
        ...(dto.email !== undefined
          ? { email: dto.email?.trim() || null }
          : {}),
        ...(dto.address !== undefined
          ? { address: dto.address?.trim() || null }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'SUPPLIER_UPDATE',
        entity: 'Supplier',
        entityId: supplier.id,
        beforeJson: existing as object,
        afterJson: supplier as object,
      },
    });

    return supplier;
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.supplier.findUnique({
      where: { id },
      include: { _count: { select: { purchases: true } } },
    });
    if (!existing) throw new NotFoundException('Fournisseur introuvable');

    if (existing._count.purchases > 0) {
      const supplier = await this.prisma.supplier.update({
        where: { id },
        data: { isActive: false },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'SUPPLIER_DEACTIVATE',
          entity: 'Supplier',
          entityId: id,
          beforeJson: { isActive: existing.isActive },
          afterJson: { isActive: false },
        },
      });
      return { id, deactivated: true, supplier };
    }

    await this.prisma.supplier.delete({ where: { id } });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'SUPPLIER_DELETE',
        entity: 'Supplier',
        entityId: id,
        beforeJson: existing as object,
      },
    });
    return { id, deleted: true };
  }
}
