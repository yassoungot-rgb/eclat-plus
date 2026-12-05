import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  Prisma,
  ReservationStatus,
  StockMovementType,
} from '@prisma/client';
import {
  ORDER_EDITABLE_STATUSES,
  ORDER_PHASE4_TRANSITIONS,
  PARTIAL_PAYMENTS_ENABLED,
  quantityAvailable,
  type OrderStatus as SharedOrderStatus,
} from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateOrderDto,
  OrderItemInputDto,
  TransitionOrderDto,
  UpdateOrderDto,
} from './dto/order.dto';

const orderInclude = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          sku: true,
          name: true,
          quantityOnHand: true,
          quantityReserved: true,
          salePrice: true,
          isActive: true,
        },
      },
    },
  },
  customer: true,
  createdBy: { select: { id: true, name: true, username: true } },
  cancelledBy: { select: { id: true, name: true, username: true } },
  reservations: true,
} satisfies Prisma.OrderInclude;

type Tx = Prisma.TransactionClient;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: {
    q?: string;
    number?: string;
    customerId?: string;
    phone?: string;
    source?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  }) {
    const take = Math.min(params?.limit ?? 100, 500);
    const where: Prisma.OrderWhereInput = {};

    if (params?.number?.trim()) {
      where.number = {
        contains: params.number.trim().toUpperCase(),
        mode: 'insensitive',
      };
    }
    if (params?.customerId) where.customerId = params.customerId;
    if (params?.source) where.source = params.source as Prisma.EnumOrderSourceFilter;
    if (params?.status) where.status = params.status as OrderStatus;

    if (params?.phone?.trim()) {
      const phone = params.phone.trim();
      where.OR = [
        { customerPhone: { contains: phone } },
        { customer: { phone: { contains: phone } } },
        { customer: { phone2: { contains: phone } } },
      ];
    }

    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { number: { contains: q.toUpperCase(), mode: 'insensitive' } },
            { customerName: { contains: q, mode: 'insensitive' } },
            { customerPhone: { contains: q } },
            { customer: { name: { contains: q, mode: 'insensitive' } } },
            { customer: { phone: { contains: q } } },
            { tiktokLiveId: { contains: q, mode: 'insensitive' } },
          ],
        },
      ];
    }

    if (params?.dateFrom || params?.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) {
        where.createdAt.gte = new Date(params.dateFrom);
      }
      if (params.dateTo) {
        const end = new Date(params.dateTo);
        // Inclure toute la journée si date seule
        if (/^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
          end.setHours(23, 59, 59, 999);
        }
        where.createdAt.lte = end;
      }
    }

    return this.prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async get(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException('Commande introuvable');
    return order;
  }

  async create(dto: CreateOrderDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const built = await this.buildItems(tx, dto.items);
      const discountAmount = dto.discountAmount ?? 0;
      const deliveryFee = dto.deliveryFee ?? 0;
      const subtotal = built.subtotal;
      if (discountAmount > subtotal) {
        throw new BadRequestException(
          'Remise globale supérieure au sous-total',
        );
      }
      const total = Math.max(0, subtotal - discountAmount) + deliveryFee;

      const customerSnap = await this.resolveCustomerSnapshot(tx, dto);

      const number = await this.nextOrderNumber(tx);

      const order = await tx.order.create({
        data: {
          number,
          source: dto.source,
          status: OrderStatus.NEW,
          paymentStatus: PaymentStatus.UNPAID,
          customerId: customerSnap.customerId,
          customerName: customerSnap.customerName,
          customerPhone: customerSnap.customerPhone,
          subtotal,
          discountAmount,
          deliveryFee,
          total,
          notes: dto.notes?.trim() || null,
          requiresDelivery: dto.requiresDelivery ?? false,
          deliveryAddress: dto.deliveryAddress?.trim() || null,
          deliveryCity: dto.deliveryCity?.trim() || null,
          deliveryDistrict: dto.deliveryDistrict?.trim() || null,
          tiktokLiveId: dto.tiktokLiveId?.trim() || null,
          createdById: userId,
          items: {
            create: built.lines,
          },
        },
        include: orderInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'ORDER_CREATE',
          entity: 'Order',
          entityId: order.id,
          afterJson: {
            number: order.number,
            total: order.total,
            source: order.source,
            itemCount: order.items.length,
          },
        },
      });

      return order;
    });
  }

  async update(id: string, dto: UpdateOrderDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) throw new NotFoundException('Commande introuvable');

      if (
        dto.paymentStatus &&
        !PARTIAL_PAYMENTS_ENABLED &&
        dto.paymentStatus !== 'UNPAID' &&
        dto.paymentStatus !== 'PAID'
      ) {
        throw new BadRequestException(
          'Paiement V1 tout-ou-rien : UNPAID ou PAID uniquement',
        );
      }

      const contentKeys = Object.keys(dto).filter((k) => k !== 'paymentStatus');
      const contentChange = contentKeys.length > 0;
      const editable = ORDER_EDITABLE_STATUSES.includes(
        existing.status as SharedOrderStatus,
      );

      if (existing.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Commande annulée non modifiable');
      }

      // Paiement seul autorisé hors livraison avancée ; contenu seulement NEW/PENDING
      if (contentChange && !editable) {
        throw new BadRequestException(
          `Modification interdite au statut ${existing.status}`,
        );
      }

      const advanced: SharedOrderStatus[] = [
        'ASSIGNED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'DELIVERY_FAILED',
        'RETURNED_TO_STORE',
      ];
      if (
        dto.paymentStatus !== undefined &&
        advanced.includes(existing.status as SharedOrderStatus)
      ) {
        throw new BadRequestException(
          `Paiement non modifiable au statut ${existing.status}`,
        );
      }

      // Mise à jour paiement seule
      if (!contentChange && dto.paymentStatus !== undefined) {
        const order = await tx.order.update({
          where: { id },
          data: { paymentStatus: dto.paymentStatus as PaymentStatus },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: {
            userId,
            action: 'ORDER_PAYMENT_STATUS',
            entity: 'Order',
            entityId: order.id,
            beforeJson: { paymentStatus: existing.paymentStatus },
            afterJson: { paymentStatus: order.paymentStatus },
          },
        });
        return order;
      }

      let subtotal = existing.subtotal;
      let lines: Array<{
        productId: string;
        productName: string;
        sku: string;
        quantity: number;
        unitPrice: number;
        discount: number;
        lineTotal: number;
      }> | null = null;

      if (dto.items) {
        const built = await this.buildItems(tx, dto.items);
        subtotal = built.subtotal;
        lines = built.lines;
        await tx.orderItem.deleteMany({ where: { orderId: id } });
      }

      const discountAmount =
        dto.discountAmount !== undefined
          ? dto.discountAmount
          : existing.discountAmount;
      const deliveryFee =
        dto.deliveryFee !== undefined ? dto.deliveryFee : existing.deliveryFee;

      if (discountAmount > subtotal) {
        throw new BadRequestException(
          'Remise globale supérieure au sous-total',
        );
      }
      const total = Math.max(0, subtotal - discountAmount) + deliveryFee;

      const customerSnap = await this.resolveCustomerSnapshot(tx, {
        customerId:
          dto.customerId === undefined
            ? existing.customerId ?? undefined
            : dto.customerId ?? undefined,
        customerName:
          dto.customerName === undefined
            ? existing.customerName ?? undefined
            : dto.customerName ?? undefined,
        customerPhone:
          dto.customerPhone === undefined
            ? existing.customerPhone ?? undefined
            : dto.customerPhone ?? undefined,
      });

      const order = await tx.order.update({
        where: { id },
        data: {
          ...(dto.source !== undefined ? { source: dto.source } : {}),
          customerId: customerSnap.customerId,
          customerName: customerSnap.customerName,
          customerPhone: customerSnap.customerPhone,
          subtotal,
          discountAmount,
          deliveryFee,
          total,
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.requiresDelivery !== undefined
            ? { requiresDelivery: dto.requiresDelivery }
            : {}),
          ...(dto.deliveryAddress !== undefined
            ? { deliveryAddress: dto.deliveryAddress?.trim() || null }
            : {}),
          ...(dto.deliveryCity !== undefined
            ? { deliveryCity: dto.deliveryCity?.trim() || null }
            : {}),
          ...(dto.deliveryDistrict !== undefined
            ? { deliveryDistrict: dto.deliveryDistrict?.trim() || null }
            : {}),
          ...(dto.tiktokLiveId !== undefined
            ? { tiktokLiveId: dto.tiktokLiveId?.trim() || null }
            : {}),
          ...(dto.paymentStatus !== undefined
            ? { paymentStatus: dto.paymentStatus as PaymentStatus }
            : {}),
          ...(lines
            ? {
                items: {
                  create: lines,
                },
              }
            : {}),
        },
        include: orderInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'ORDER_UPDATE',
          entity: 'Order',
          entityId: order.id,
          beforeJson: {
            status: existing.status,
            total: existing.total,
          },
          afterJson: {
            status: order.status,
            total: order.total,
          },
        },
      });

      return order;
    });
  }

  async transition(id: string, dto: TransitionOrderDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true, reservations: true },
      });
      if (!order) throw new NotFoundException('Commande introuvable');

      const from = order.status as SharedOrderStatus;
      const to = dto.status as SharedOrderStatus;

      if (from === to) {
        throw new BadRequestException(`Commande déjà en statut ${to}`);
      }

      const allowed = ORDER_PHASE4_TRANSITIONS[from] ?? [];
      if (!allowed.includes(to)) {
        throw new BadRequestException(
          `Transition ${from} → ${to} non autorisée en Phase 4`,
        );
      }

      if (to === 'CANCELLED') {
        await this.releaseReservations(tx, order, userId);
        const updated = await tx.order.update({
          where: { id },
          data: {
            status: OrderStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledById: userId,
            cancelReason: dto.cancelReason?.trim() || null,
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: {
            userId,
            action: 'ORDER_STATUS_CHANGE',
            entity: 'Order',
            entityId: id,
            beforeJson: { status: from },
            afterJson: {
              status: to,
              cancelReason: updated.cancelReason,
            },
          },
        });
        return updated;
      }

      if (to === 'CONFIRMED') {
        await this.reserveStock(tx, order, userId);
        const updated = await tx.order.update({
          where: { id },
          data: {
            status: OrderStatus.CONFIRMED,
            confirmedAt: new Date(),
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: {
            userId,
            action: 'ORDER_STATUS_CHANGE',
            entity: 'Order',
            entityId: id,
            beforeJson: { status: from },
            afterJson: { status: to },
          },
        });
        return updated;
      }

      const updated = await tx.order.update({
        where: { id },
        data: { status: to as OrderStatus },
        include: orderInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'ORDER_STATUS_CHANGE',
          entity: 'Order',
          entityId: id,
          beforeJson: { status: from },
          afterJson: { status: to },
        },
      });
      return updated;
    });
  }

  private async reserveStock(
    tx: Tx,
    order: {
      id: string;
      items: Array<{
        id: string;
        productId: string;
        quantity: number;
        productName: string;
      }>;
      reservations: Array<{ status: ReservationStatus }>;
    },
    userId: string,
  ) {
    const hasActive = order.reservations.some(
      (r) => r.status === ReservationStatus.ACTIVE,
    );
    if (hasActive) {
      throw new BadRequestException('Stock déjà réservé pour cette commande');
    }

    // Agréger quantités par produit (multi-lignes même SKU)
    const needed = new Map<string, number>();
    for (const item of order.items) {
      needed.set(
        item.productId,
        (needed.get(item.productId) ?? 0) + item.quantity,
      );
    }

    for (const [productId, qty] of needed) {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product || !product.isActive) {
        throw new BadRequestException(
          `Produit indisponible pour réservation (${productId})`,
        );
      }
      const available = quantityAvailable(
        product.quantityOnHand,
        product.quantityReserved,
      );
      if (available < qty) {
        throw new BadRequestException(
          `Stock disponible insuffisant pour « ${product.name} » (disponible: ${available}, demandé: ${qty})`,
        );
      }
    }

    for (const item of order.items) {
      const product = await tx.product.findUnique({
        where: { id: item.productId },
      });
      if (!product) {
        throw new NotFoundException(`Produit ${item.productId} introuvable`);
      }

      const previousOnHand = product.quantityOnHand;
      const previousReserved = product.quantityReserved;
      const newReserved = previousReserved + item.quantity;

      if (previousOnHand - newReserved < 0) {
        throw new BadRequestException(
          `Stock disponible insuffisant pour « ${product.name} »`,
        );
      }

      await tx.product.update({
        where: { id: product.id },
        data: { quantityReserved: newReserved },
      });

      await tx.stockReservation.create({
        data: {
          productId: product.id,
          orderId: order.id,
          orderItemId: item.id,
          quantity: item.quantity,
          status: ReservationStatus.ACTIVE,
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: StockMovementType.RESERVE,
          quantity: item.quantity,
          previousOnHand,
          newOnHand: previousOnHand,
          previousReserved,
          newReserved,
          note: `Réservation commande`,
          orderId: order.id,
          createdById: userId,
        },
      });
    }
  }

  private async releaseReservations(
    tx: Tx,
    order: {
      id: string;
      reservations: Array<{
        id: string;
        productId: string;
        quantity: number;
        status: ReservationStatus;
      }>;
    },
    userId: string,
  ) {
    const active = order.reservations.filter(
      (r) => r.status === ReservationStatus.ACTIVE,
    );
    if (active.length === 0) return;

    for (const reservation of active) {
      const product = await tx.product.findUnique({
        where: { id: reservation.productId },
      });
      if (!product) continue;

      const previousOnHand = product.quantityOnHand;
      const previousReserved = product.quantityReserved;
      const newReserved = Math.max(0, previousReserved - reservation.quantity);

      await tx.product.update({
        where: { id: product.id },
        data: { quantityReserved: newReserved },
      });

      await tx.stockReservation.update({
        where: { id: reservation.id },
        data: {
          status: ReservationStatus.RELEASED,
          releasedAt: new Date(),
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: StockMovementType.RELEASE,
          quantity: reservation.quantity,
          previousOnHand,
          newOnHand: previousOnHand,
          previousReserved,
          newReserved,
          note: 'Libération réservation (annulation)',
          orderId: order.id,
          createdById: userId,
        },
      });
    }
  }

  private async buildItems(tx: Tx, items: OrderItemInputDto[]) {
    const lines: Array<{
      productId: string;
      productName: string;
      sku: string;
      quantity: number;
      unitPrice: number;
      discount: number;
      lineTotal: number;
    }> = [];

    let subtotal = 0;

    for (const item of items) {
      const product = await tx.product.findUnique({
        where: { id: item.productId },
      });
      if (!product) {
        throw new NotFoundException(`Produit ${item.productId} introuvable`);
      }
      if (!product.isActive) {
        throw new BadRequestException(`Produit inactif : ${product.name}`);
      }

      const unitPrice =
        item.unitPrice !== undefined ? item.unitPrice : product.salePrice;
      const discount = item.discount ?? 0;
      const raw = unitPrice * item.quantity;
      if (discount > raw) {
        throw new BadRequestException(
          `Remise ligne supérieure au montant pour ${product.sku}`,
        );
      }
      const lineTotal = raw - discount;
      subtotal += lineTotal;

      lines.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: item.quantity,
        unitPrice,
        discount,
        lineTotal,
      });
    }

    return { lines, subtotal };
  }

  private async resolveCustomerSnapshot(
    tx: Tx,
    dto: {
      customerId?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
    },
  ) {
    if (dto.customerId) {
      const customer = await tx.customer.findUnique({
        where: { id: dto.customerId },
      });
      if (!customer) throw new NotFoundException('Client introuvable');
      return {
        customerId: customer.id,
        customerName: dto.customerName?.trim() || customer.name,
        customerPhone: dto.customerPhone?.trim() || customer.phone,
      };
    }
    return {
      customerId: null as string | null,
      customerName: dto.customerName?.trim() || null,
      customerPhone: dto.customerPhone?.trim() || null,
    };
  }

  /** Génère ECLAT-###### via Setting orders.next_seq (transactionnel). */
  private async nextOrderNumber(tx: Tx): Promise<string> {
    const key = 'orders.next_seq';
    const setting = await tx.setting.findUnique({ where: { key } });
    let next = 1;
    if (setting && typeof setting.valueJson === 'number') {
      next = setting.valueJson;
    } else if (
      setting &&
      typeof setting.valueJson === 'object' &&
      setting.valueJson !== null &&
      'value' in (setting.valueJson as object)
    ) {
      next = Number((setting.valueJson as { value: number }).value) || 1;
    }

    await tx.setting.upsert({
      where: { key },
      create: { key, valueJson: next + 1 },
      update: { valueJson: next + 1 },
    });

    return `ECLAT-${String(next).padStart(6, '0')}`;
  }
}
