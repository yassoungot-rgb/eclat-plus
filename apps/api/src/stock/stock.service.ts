import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';
import {
  isLowStock,
  isOutOfStock,
  quantityAvailable,
  type ManualStockInputType,
} from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import { presentProduct } from '../common/product-presenter';
import { CreateStockMovementDto } from './dto/create-movement.dto';

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  async listMovements(params?: {
    productId?: string;
    type?: StockMovementType;
    limit?: number;
  }) {
    const take = Math.min(params?.limit ?? 100, 500);
    return this.prisma.stockMovement.findMany({
      where: {
        productId: params?.productId,
        type: params?.type,
      },
      include: {
        product: { select: { id: true, sku: true, name: true } },
        createdBy: { select: { id: true, name: true, username: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async listAlerts() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: { category: true, brand: true },
      orderBy: { name: 'asc' },
    });

    const presented = products.map(presentProduct);
    const low = presented.filter((p) => p.isLowStock);
    const out = presented.filter((p) => p.isOutOfStock);

    return {
      lowStock: low,
      outOfStock: out,
      counts: {
        lowStock: low.length,
        outOfStock: out.length,
      },
    };
  }

  async createMovement(dto: CreateStockMovementDto, userId: string) {
    const resolved = this.resolveInput(dto);

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: dto.productId },
      });
      if (!product) throw new NotFoundException('Produit introuvable');
      if (!product.isActive) {
        throw new BadRequestException('Produit inactif');
      }

      const previousOnHand = product.quantityOnHand;
      const previousReserved = product.quantityReserved;
      const available = quantityAvailable(previousOnHand, previousReserved);

      let newOnHand = previousOnHand;
      let quantity = resolved.quantity;
      const movementType = resolved.prismaType;

      if (movementType === StockMovementType.IN) {
        newOnHand = previousOnHand + quantity;
      } else if (movementType === StockMovementType.OUT) {
        if (available < quantity) {
          throw new BadRequestException(
            `Stock disponible insuffisant (disponible: ${available}, demandé: ${quantity})`,
          );
        }
        newOnHand = previousOnHand - quantity;
      } else if (movementType === StockMovementType.ADJUSTMENT) {
        if (resolved.targetOnHand === undefined) {
          throw new BadRequestException(
            'targetOnHand requis pour un ajustement',
          );
        }
        if (resolved.targetOnHand < previousReserved) {
          throw new BadRequestException(
            `Ajustement impossible : cible ${resolved.targetOnHand} < réservé ${previousReserved}`,
          );
        }
        newOnHand = resolved.targetOnHand;
        quantity = Math.abs(newOnHand - previousOnHand);
        if (quantity === 0) {
          throw new BadRequestException('Aucun changement de stock');
        }
      } else {
        throw new BadRequestException('Type de mouvement non supporté en Phase 3');
      }

      // Disponible ne doit jamais être négatif
      if (newOnHand - previousReserved < 0) {
        throw new BadRequestException('Opération conduirait à un stock négatif');
      }

      const updated = await tx.product.update({
        where: { id: product.id },
        data: { quantityOnHand: newOnHand },
        include: { category: true, brand: true },
      });

      const movement = await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: movementType,
          quantity,
          previousOnHand,
          newOnHand,
          previousReserved,
          newReserved: previousReserved,
          note: resolved.note,
          createdById: userId,
        },
        include: {
          product: { select: { id: true, sku: true, name: true } },
          createdBy: { select: { id: true, name: true, username: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'STOCK_MOVEMENT',
          entity: 'StockMovement',
          entityId: movement.id,
          beforeJson: {
            quantityOnHand: previousOnHand,
            quantityReserved: previousReserved,
            quantityAvailable: available,
          },
          afterJson: {
            type: movementType,
            inputType: dto.type,
            quantity,
            quantityOnHand: newOnHand,
            quantityAvailable: quantityAvailable(
              newOnHand,
              previousReserved,
            ),
            isLowStock: isLowStock(updated),
            isOutOfStock: isOutOfStock(updated),
          },
        },
      });

      return {
        movement,
        product: presentProduct(updated),
      };
    });
  }

  private resolveInput(dto: CreateStockMovementDto): {
    prismaType: StockMovementType;
    quantity: number;
    targetOnHand?: number;
    note: string | null;
  } {
    const inputType = dto.type as ManualStockInputType;
    const baseNote = dto.note?.trim() || '';

    if (inputType === 'DAMAGED' || inputType === 'EXPIRED') {
      const qty = dto.quantity;
      if (!qty || qty < 1) {
        throw new BadRequestException('quantity requis pour DAMAGED/EXPIRED');
      }
      const tag = `[${inputType}]`;
      return {
        prismaType: StockMovementType.OUT,
        quantity: qty,
        note: baseNote ? `${tag} ${baseNote}` : tag,
      };
    }

    if (inputType === 'IN' || inputType === 'OUT') {
      const qty = dto.quantity;
      if (!qty || qty < 1) {
        throw new BadRequestException('quantity requis');
      }
      return {
        prismaType:
          inputType === 'IN' ? StockMovementType.IN : StockMovementType.OUT,
        quantity: qty,
        note: baseNote || null,
      };
    }

    if (inputType === 'ADJUSTMENT') {
      if (dto.targetOnHand === undefined || dto.targetOnHand < 0) {
        throw new BadRequestException('targetOnHand requis pour ADJUSTMENT');
      }
      return {
        prismaType: StockMovementType.ADJUSTMENT,
        quantity: 0,
        targetOnHand: dto.targetOnHand,
        note: baseNote || null,
      };
    }

    throw new BadRequestException('Type de mouvement invalide');
  }
}
