import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';

@Injectable()
export class BrandsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.brand.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  async get(id: string) {
    const brand = await this.prisma.brand.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!brand) throw new NotFoundException('Marque introuvable');
    return brand;
  }

  async create(dto: CreateBrandDto, userId: string) {
    try {
      const brand = await this.prisma.brand.create({
        data: { name: dto.name.trim() },
      });
      await this.audit(userId, 'BRAND_CREATE', brand.id, null, brand);
      return brand;
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async update(id: string, dto: UpdateBrandDto, userId: string) {
    const before = await this.get(id);
    try {
      const brand = await this.prisma.brand.update({
        where: { id },
        data: { name: dto.name?.trim() },
      });
      await this.audit(userId, 'BRAND_UPDATE', id, before, brand);
      return brand;
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async remove(id: string, userId: string) {
    const before = await this.get(id);
    await this.prisma.brand.delete({ where: { id } });
    await this.audit(userId, 'BRAND_DELETE', id, before, null);
    return { ok: true };
  }

  private rethrowUnique(e: unknown): never {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      throw new ConflictException('Nom de marque déjà utilisé');
    }
    throw e;
  }

  private audit(
    userId: string,
    action: string,
    entityId: string,
    before: unknown,
    after: unknown,
  ) {
    return this.prisma.auditLog.create({
      data: {
        userId,
        action,
        entity: 'Brand',
        entityId,
        beforeJson: before as object | undefined,
        afterJson: after as object | undefined,
      },
    });
  }
}
