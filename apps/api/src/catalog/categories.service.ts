import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { slugify } from '@eclat-plus/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  async get(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!category) throw new NotFoundException('Catégorie introuvable');
    return category;
  }

  async create(dto: CreateCategoryDto, userId: string) {
    const slug = dto.slug?.trim() || slugify(dto.name);
    try {
      const category = await this.prisma.category.create({
        data: { name: dto.name.trim(), slug },
      });
      await this.audit(userId, 'CATEGORY_CREATE', category.id, null, category);
      return category;
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async update(id: string, dto: UpdateCategoryDto, userId: string) {
    const before = await this.get(id);
    const data: Prisma.CategoryUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.slug !== undefined) data.slug = dto.slug.trim();
    else if (dto.name !== undefined) data.slug = slugify(dto.name);

    try {
      const category = await this.prisma.category.update({
        where: { id },
        data,
      });
      await this.audit(userId, 'CATEGORY_UPDATE', id, before, category);
      return category;
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async remove(id: string, userId: string) {
    const before = await this.get(id);
    await this.prisma.category.delete({ where: { id } });
    await this.audit(userId, 'CATEGORY_DELETE', id, before, null);
    return { ok: true };
  }

  private rethrowUnique(e: unknown): never {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      throw new ConflictException('Nom ou slug de catégorie déjà utilisé');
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
        entity: 'Category',
        entityId,
        beforeJson: before as object | undefined,
        afterJson: after as object | undefined,
      },
    });
  }
}
