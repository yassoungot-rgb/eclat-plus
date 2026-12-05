import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { presentProduct } from '../common/product-presenter';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';

const productInclude = {
  category: true,
  brand: true,
} satisfies Prisma.ProductInclude;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: {
    q?: string;
    categoryId?: string;
    brandId?: string;
    activeOnly?: boolean;
    lowStock?: boolean;
  }) {
    const where: Prisma.ProductWhereInput = {};
    if (params?.q) {
      where.OR = [
        { name: { contains: params.q, mode: 'insensitive' } },
        { sku: { contains: params.q, mode: 'insensitive' } },
      ];
    }
    if (params?.categoryId) where.categoryId = params.categoryId;
    if (params?.brandId) where.brandId = params.brandId;
    if (params?.activeOnly) where.isActive = true;

    const products = await this.prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: { name: 'asc' },
    });

    const presented = products.map(presentProduct);
    if (params?.lowStock) {
      return presented.filter((p) => p.isLowStock);
    }
    return presented;
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: productInclude,
    });
    if (!product) throw new NotFoundException('Produit introuvable');
    return presentProduct(product);
  }

  async create(dto: CreateProductDto, userId: string) {
    try {
      const product = await this.prisma.product.create({
        data: {
          sku: dto.sku.trim().toUpperCase(),
          name: dto.name.trim(),
          description: dto.description?.trim(),
          unit: dto.unit?.trim() || 'unité',
          salePrice: dto.salePrice,
          costPrice: dto.costPrice ?? 0,
          lowStockThreshold: dto.lowStockThreshold ?? 5,
          categoryId: dto.categoryId || null,
          brandId: dto.brandId || null,
          isActive: dto.isActive ?? true,
          quantityOnHand: 0,
          quantityReserved: 0,
        },
        include: productInclude,
      });
      await this.audit(userId, 'PRODUCT_CREATE', product.id, null, product);
      return presentProduct(product);
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async update(id: string, dto: UpdateProductDto, userId: string) {
    const before = await this.prisma.product.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Produit introuvable');

    try {
      const product = await this.prisma.product.update({
        where: { id },
        data: {
          sku: dto.sku !== undefined ? dto.sku.trim().toUpperCase() : undefined,
          name: dto.name !== undefined ? dto.name.trim() : undefined,
          description:
            dto.description !== undefined
              ? dto.description.trim()
              : undefined,
          unit: dto.unit !== undefined ? dto.unit.trim() : undefined,
          salePrice: dto.salePrice,
          costPrice: dto.costPrice,
          lowStockThreshold: dto.lowStockThreshold,
          categoryId:
            dto.categoryId !== undefined ? dto.categoryId || null : undefined,
          brandId: dto.brandId !== undefined ? dto.brandId || null : undefined,
          isActive: dto.isActive,
        },
        include: productInclude,
      });
      await this.audit(userId, 'PRODUCT_UPDATE', id, before, product);
      return presentProduct(product);
    } catch (e) {
      this.rethrowUnique(e);
    }
  }

  async remove(id: string, userId: string) {
    const before = await this.prisma.product.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Produit introuvable');
    // Soft-delete métier : désactivation (évite casser FK commandes futures)
    const product = await this.prisma.product.update({
      where: { id },
      data: { isActive: false },
      include: productInclude,
    });
    await this.audit(userId, 'PRODUCT_DEACTIVATE', id, before, product);
    return presentProduct(product);
  }

  private rethrowUnique(e: unknown): never {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      throw new ConflictException('SKU déjà utilisé');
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
        entity: 'Product',
        entityId,
        beforeJson: before as object | undefined,
        afterJson: after as object | undefined,
      },
    });
  }
}
