import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CashTxType,
  OrderStatus,
  PaymentMethod,
  Prisma,
  ReservationStatus,
  StockMovementType,
} from '@prisma/client';
import {
  DELIVERY_STATUS_TRANSITIONS,
  type OrderStatus as SharedOrderStatus,
} from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertDayNotClosed,
  toBusinessDate,
} from '../finance/day-lock';
import {
  AssignDeliveriesDto,
  CollectPaymentDto,
  RemittanceConfirmDto,
  RemittanceRequestDto,
  TransitionDeliveryDto,
} from './dto/delivery.dto';

const deliveryInclude = {
  order: {
    include: {
      items: true,
      customer: true,
      reservations: true,
    },
  },
  assignments: {
    include: {
      courier: { select: { id: true, name: true, username: true, phone: true } },
      assignedBy: { select: { id: true, name: true, username: true } },
    },
    orderBy: { assignedAt: 'desc' as const },
  },
  payments: {
    include: {
      collectedBy: { select: { id: true, name: true, username: true } },
    },
    orderBy: { collectedAt: 'desc' as const },
  },
} satisfies Prisma.DeliveryInclude;

type Tx = Prisma.TransactionClient;

@Injectable()
export class DeliveriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: {
    status?: string;
    courierUserId?: string;
    q?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  }) {
    const take = Math.min(params?.limit ?? 100, 500);
    const where: Prisma.DeliveryWhereInput = {};

    if (params?.status) where.status = params.status as OrderStatus;

    if (params?.courierUserId) {
      where.assignments = {
        some: {
          courierUserId: params.courierUserId,
          status: {
            in: [
              AssignmentStatus.ASSIGNED,
              AssignmentStatus.ACCEPTED,
              AssignmentStatus.IN_PROGRESS,
              AssignmentStatus.COMPLETED,
              AssignmentStatus.FAILED,
            ],
          },
        },
      };
    }

    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { trackingCode: { contains: q, mode: 'insensitive' } },
        { recipientName: { contains: q, mode: 'insensitive' } },
        { recipientPhone: { contains: q } },
        { order: { number: { contains: q.toUpperCase(), mode: 'insensitive' } } },
      ];
    }

    if (params?.dateFrom || params?.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) where.createdAt.gte = new Date(params.dateFrom);
      if (params.dateTo) {
        const end = new Date(params.dateTo);
        if (/^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
          end.setHours(23, 59, 59, 999);
        }
        where.createdAt.lte = end;
      }
    }

    return this.prisma.delivery.findMany({
      where,
      include: deliveryInclude,
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async get(id: string) {
    const delivery = await this.prisma.delivery.findUnique({
      where: { id },
      include: deliveryInclude,
    });
    if (!delivery) throw new NotFoundException('Livraison introuvable');
    return delivery;
  }

  async listCouriers() {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        roles: { some: { role: { code: 'DELIVERY' } } },
      },
      select: {
        id: true,
        name: true,
        username: true,
        phone: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  /** Affecte une ou plusieurs commandes prêtes à un livreur. */
  async assign(dto: AssignDeliveriesDto, assignedById: string) {
    return this.prisma.$transaction(async (tx) => {
      const courier = await tx.user.findUnique({
        where: { id: dto.courierUserId },
        include: { roles: { include: { role: true } } },
      });
      if (!courier || !courier.isActive) {
        throw new BadRequestException('Livreur introuvable ou inactif');
      }
      const isCourier = courier.roles.some((r) => r.role.code === 'DELIVERY');
      if (!isCourier) {
        throw new BadRequestException(
          'L’utilisateur cible n’a pas le rôle Livreur',
        );
      }

      const results = [];
      for (const orderId of dto.orderIds) {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { delivery: true, items: true },
        });
        if (!order) {
          throw new NotFoundException(`Commande ${orderId} introuvable`);
        }
        if (order.status === OrderStatus.CANCELLED) {
          throw new BadRequestException(
            `Commande ${order.number} annulée — affectation impossible`,
          );
        }
        if (
          order.status !== OrderStatus.READY_FOR_DELIVERY &&
          order.status !== OrderStatus.ASSIGNED
        ) {
          throw new BadRequestException(
            `Commande ${order.number} doit être READY_FOR_DELIVERY (actuel: ${order.status})`,
          );
        }
        if (!order.requiresDelivery) {
          throw new BadRequestException(
            `Commande ${order.number} ne nécessite pas de livraison`,
          );
        }

        let delivery = order.delivery;
        if (!delivery) {
          delivery = await this.createDeliveryFromOrder(tx, order);
        }

        // Réaffecter : marquer anciennes assignments actives comme REASSIGNED
        await tx.deliveryAssignment.updateMany({
          where: {
            deliveryId: delivery.id,
            status: {
              in: [
                AssignmentStatus.ASSIGNED,
                AssignmentStatus.ACCEPTED,
                AssignmentStatus.IN_PROGRESS,
              ],
            },
          },
          data: { status: AssignmentStatus.REASSIGNED },
        });

        await tx.deliveryAssignment.create({
          data: {
            deliveryId: delivery.id,
            courierUserId: dto.courierUserId,
            assignedById,
            status: AssignmentStatus.ASSIGNED,
            notes: dto.notes?.trim() || null,
          },
        });

        const updated = await tx.delivery.update({
          where: { id: delivery.id },
          data: {
            status: OrderStatus.ASSIGNED,
            ...(dto.notes !== undefined
              ? { notes: dto.notes?.trim() || delivery.notes }
              : {}),
          },
          include: deliveryInclude,
        });

        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.ASSIGNED },
        });

        await tx.auditLog.create({
          data: {
            userId: assignedById,
            action: 'DELIVERY_ASSIGN',
            entity: 'Delivery',
            entityId: delivery.id,
            afterJson: {
              orderId: order.id,
              orderNumber: order.number,
              courierUserId: dto.courierUserId,
            },
          },
        });

        results.push(updated);
      }

      return results;
    });
  }

  async transition(
    id: string,
    dto: TransitionDeliveryDto,
    userId: string,
    roles: string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery.findUnique({
        where: { id },
        include: {
          order: { include: { items: true, reservations: true } },
          assignments: {
            where: {
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.ACCEPTED,
                  AssignmentStatus.IN_PROGRESS,
                ],
              },
            },
            orderBy: { assignedAt: 'desc' },
            take: 1,
          },
          payments: true,
        },
      });
      if (!delivery) throw new NotFoundException('Livraison introuvable');

      const from = delivery.status as SharedOrderStatus;
      const to = dto.status as SharedOrderStatus;

      if (from === to) {
        throw new BadRequestException(`Livraison déjà en statut ${to}`);
      }

      const allowed = DELIVERY_STATUS_TRANSITIONS[from] ?? [];
      if (!allowed.includes(to)) {
        throw new BadRequestException(
          `Transition livraison ${from} → ${to} non autorisée`,
        );
      }

      const isCourierOnly =
        roles.includes('DELIVERY') &&
        !roles.some((r) =>
          ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_AGENT'].includes(r),
        );

      if (isCourierOnly) {
        const active = delivery.assignments[0];
        if (!active || active.courierUserId !== userId) {
          throw new ForbiddenException(
            'Mission non affectée à ce livreur',
          );
        }
        // Livreur : pas de retour boutique (vérif boutique) ni annulation
        if (to === 'RETURNED_TO_STORE' || to === 'CANCELLED') {
          throw new ForbiddenException(
            'Retour boutique / annulation réservés à la boutique',
          );
        }
        if (to === 'READY_FOR_DELIVERY') {
          throw new ForbiddenException('Désaffectation réservée à la boutique');
        }
      }

      // Effets stock
      if (to === 'DELIVERED') {
        await this.consumeReservations(tx, delivery, userId);
      } else if (to === 'RETURNED_TO_STORE') {
        await this.returnOrReleaseStock(tx, delivery, userId);
      } else if (to === 'CANCELLED') {
        // Si encore réservé (pas livré) → libérer
        const hasConsumed = delivery.order.reservations.some(
          (r) => r.status === ReservationStatus.CONSUMED,
        );
        if (hasConsumed) {
          throw new BadRequestException(
            'Annulation impossible après sortie stock (livraison déjà effectuée)',
          );
        }
        await this.releaseReservations(tx, delivery, userId);
      } else if (to === 'READY_FOR_DELIVERY') {
        // Désaffectation
        await tx.deliveryAssignment.updateMany({
          where: {
            deliveryId: delivery.id,
            status: {
              in: [
                AssignmentStatus.ASSIGNED,
                AssignmentStatus.ACCEPTED,
                AssignmentStatus.IN_PROGRESS,
              ],
            },
          },
          data: { status: AssignmentStatus.CANCELLED },
        });
      }

      // Mise à jour assignment active
      const activeAssignment = delivery.assignments[0];
      if (activeAssignment) {
        if (to === 'OUT_FOR_DELIVERY') {
          await tx.deliveryAssignment.update({
            where: { id: activeAssignment.id },
            data: {
              status: AssignmentStatus.IN_PROGRESS,
              acceptedAt: activeAssignment.acceptedAt ?? new Date(),
            },
          });
        } else if (to === 'DELIVERED') {
          await tx.deliveryAssignment.update({
            where: { id: activeAssignment.id },
            data: {
              status: AssignmentStatus.COMPLETED,
              completedAt: new Date(),
            },
          });
        } else if (to === 'DELIVERY_FAILED') {
          await tx.deliveryAssignment.update({
            where: { id: activeAssignment.id },
            data: { status: AssignmentStatus.FAILED },
          });
        } else if (to === 'CANCELLED') {
          await tx.deliveryAssignment.update({
            where: { id: activeAssignment.id },
            data: { status: AssignmentStatus.CANCELLED },
          });
        }
      }

      const now = new Date();
      const updated = await tx.delivery.update({
        where: { id },
        data: {
          status: to as OrderStatus,
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(to === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(to === 'DELIVERY_FAILED' ? { failedAt: now } : {}),
          ...(to === 'RETURNED_TO_STORE' ? { returnedAt: now } : {}),
        },
        include: deliveryInclude,
      });

      await tx.order.update({
        where: { id: delivery.orderId },
        data: { status: to as OrderStatus },
      });

      // Encaissement optionnel à la livraison
      if (
        to === 'DELIVERED' &&
        dto.collectedAmount !== undefined &&
        dto.collectedAmount > 0
      ) {
        if (!dto.paymentMethod) {
          throw new BadRequestException(
            'paymentMethod requis avec collectedAmount',
          );
        }
        await tx.deliveryPayment.create({
          data: {
            deliveryId: delivery.id,
            collectedById: userId,
            method: dto.paymentMethod as PaymentMethod,
            amount: dto.collectedAmount,
            notes: dto.notes?.trim() || null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'DELIVERY_STATUS_CHANGE',
          entity: 'Delivery',
          entityId: id,
          beforeJson: { status: from },
          afterJson: {
            status: to,
            notes: dto.notes ?? null,
            collectedAmount: dto.collectedAmount ?? null,
          },
        },
      });

      return tx.delivery.findUniqueOrThrow({
        where: { id },
        include: deliveryInclude,
      });
    });
  }

  async collect(
    id: string,
    dto: CollectPaymentDto,
    userId: string,
    roles: string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery.findUnique({
        where: { id },
        include: {
          assignments: {
            where: {
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.ACCEPTED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.COMPLETED,
                ],
              },
            },
            orderBy: { assignedAt: 'desc' },
            take: 1,
          },
        },
      });
      if (!delivery) throw new NotFoundException('Livraison introuvable');

      const isCourierOnly =
        roles.includes('DELIVERY') &&
        !roles.some((r) =>
          ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_AGENT'].includes(r),
        );
      if (isCourierOnly) {
        const active = delivery.assignments[0];
        if (!active || active.courierUserId !== userId) {
          throw new ForbiddenException('Mission non affectée à ce livreur');
        }
      }

      if (
        delivery.status !== OrderStatus.OUT_FOR_DELIVERY &&
        delivery.status !== OrderStatus.DELIVERED &&
        delivery.status !== OrderStatus.DELIVERY_FAILED
      ) {
        throw new BadRequestException(
          'Encaissement autorisé seulement en cours / livrée / échec',
        );
      }

      const payment = await tx.deliveryPayment.create({
        data: {
          deliveryId: id,
          collectedById: userId,
          method: dto.method as PaymentMethod,
          amount: dto.amount,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'DELIVERY_COLLECT',
          entity: 'DeliveryPayment',
          entityId: payment.id,
          afterJson: {
            deliveryId: id,
            amount: dto.amount,
            method: dto.method,
          },
        },
      });

      return payment;
    });
  }

  // ─── Espace livreur ───────────────────────────────────────────────────────

  async myMissions(courierUserId: string, params?: { date?: string }) {
    const day = params?.date ? new Date(params.date) : new Date();
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(day);
    end.setHours(23, 59, 59, 999);

    return this.prisma.deliveryAssignment.findMany({
      where: {
        courierUserId,
        status: {
          notIn: [AssignmentStatus.REASSIGNED, AssignmentStatus.CANCELLED],
        },
        OR: [
          { assignedAt: { gte: start, lte: end } },
          {
            delivery: {
              status: {
                in: [
                  OrderStatus.ASSIGNED,
                  OrderStatus.OUT_FOR_DELIVERY,
                  OrderStatus.DELIVERY_FAILED,
                ],
              },
            },
          },
        ],
      },
      include: {
        delivery: { include: deliveryInclude },
      },
      orderBy: { assignedAt: 'desc' },
    });
  }

  async myMission(assignmentOrDeliveryId: string, courierUserId: string) {
    // Accepte assignment id ou delivery id
    let assignment = await this.prisma.deliveryAssignment.findFirst({
      where: {
        id: assignmentOrDeliveryId,
        courierUserId,
        status: { notIn: [AssignmentStatus.REASSIGNED] },
      },
      include: { delivery: { include: deliveryInclude } },
    });

    if (!assignment) {
      assignment = await this.prisma.deliveryAssignment.findFirst({
        where: {
          deliveryId: assignmentOrDeliveryId,
          courierUserId,
          status: {
            in: [
              AssignmentStatus.ASSIGNED,
              AssignmentStatus.ACCEPTED,
              AssignmentStatus.IN_PROGRESS,
              AssignmentStatus.COMPLETED,
              AssignmentStatus.FAILED,
            ],
          },
        },
        include: { delivery: { include: deliveryInclude } },
        orderBy: { assignedAt: 'desc' },
      });
    }

    if (!assignment) {
      throw new NotFoundException('Mission introuvable pour ce livreur');
    }
    return assignment;
  }

  async requestRemittance(courierUserId: string, dto: RemittanceRequestDto) {
    return this.prisma.$transaction(async (tx) => {
      const where: Prisma.DeliveryPaymentWhereInput = {
        collectedById: courierUserId,
        remittedAt: null,
        remittanceRequestedAt: null,
      };
      if (dto.deliveryPaymentIds?.length) {
        where.id = { in: dto.deliveryPaymentIds };
      }

      const payments = await tx.deliveryPayment.findMany({ where });
      if (payments.length === 0) {
        throw new BadRequestException(
          'Aucun encaissement éligible à une demande de reversement',
        );
      }

      const now = new Date();
      await tx.deliveryPayment.updateMany({
        where: { id: { in: payments.map((p) => p.id) } },
        data: { remittanceRequestedAt: now },
      });

      await tx.auditLog.create({
        data: {
          userId: courierUserId,
          action: 'REMITTANCE_REQUEST',
          entity: 'DeliveryPayment',
          entityId: payments[0].id,
          afterJson: {
            paymentIds: payments.map((p) => p.id),
            total: payments.reduce((s, p) => s + p.amount, 0),
          },
        },
      });

      return {
        requestedAt: now,
        count: payments.length,
        totalAmount: payments.reduce((s, p) => s + p.amount, 0),
        paymentIds: payments.map((p) => p.id),
      };
    });
  }

  async listPendingRemittances(courierUserId?: string) {
    return this.prisma.deliveryPayment.findMany({
      where: {
        remittedAt: null,
        remittanceRequestedAt: { not: null },
        ...(courierUserId ? { collectedById: courierUserId } : {}),
      },
      include: {
        collectedBy: { select: { id: true, name: true, username: true } },
        delivery: {
          select: {
            id: true,
            trackingCode: true,
            recipientName: true,
            order: { select: { id: true, number: true, total: true } },
          },
        },
      },
      orderBy: { remittanceRequestedAt: 'asc' },
    });
  }

  async myPendingCollections(courierUserId: string) {
    const payments = await this.prisma.deliveryPayment.findMany({
      where: { collectedById: courierUserId },
      include: {
        delivery: {
          select: {
            id: true,
            trackingCode: true,
            status: true,
            order: { select: { number: true, total: true } },
          },
        },
      },
      orderBy: { collectedAt: 'desc' },
    });

    const held = payments.filter((p) => !p.remittedAt);
    const requested = held.filter((p) => p.remittanceRequestedAt);
    const remitted = payments.filter((p) => p.remittedAt);

    return {
      heldAmount: held.reduce((s, p) => s + p.amount, 0),
      requestedAmount: requested.reduce((s, p) => s + p.amount, 0),
      remittedAmount: remitted.reduce((s, p) => s + p.amount, 0),
      payments,
    };
  }

  /** Confirme un reversement → CashTransaction REMITTANCE (pas de nouvelle vente). */
  async confirmRemittance(dto: RemittanceConfirmDto, confirmedById: string) {
    return this.prisma.$transaction(async (tx) => {
      const payments = await tx.deliveryPayment.findMany({
        where: { id: { in: dto.deliveryPaymentIds } },
      });
      if (payments.length !== dto.deliveryPaymentIds.length) {
        throw new BadRequestException('Un ou plusieurs paiements introuvables');
      }
      for (const p of payments) {
        if (p.remittedAt) {
          throw new BadRequestException(
            `Paiement ${p.id} déjà reversé — double comptage refusé`,
          );
        }
        if (!p.remittanceRequestedAt) {
          throw new BadRequestException(
            `Paiement ${p.id} : le livreur doit d’abord déclarer le reversement`,
          );
        }
      }

      const register = await tx.cashRegister.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!register) {
        throw new BadRequestException('Aucune caisse active');
      }

      const total = payments.reduce((s, p) => s + p.amount, 0);
      const businessDate = toBusinessDate();
      await assertDayNotClosed(tx, register.id, businessDate);

      const cashTx = await tx.cashTransaction.create({
        data: {
          registerId: register.id,
          type: CashTxType.REMITTANCE,
          amount: total,
          businessDate,
          label: `Reversement livreur (${payments.length} encaissement(s))`,
          createdById: confirmedById,
        },
      });

      const now = new Date();
      await tx.deliveryPayment.updateMany({
        where: { id: { in: payments.map((p) => p.id) } },
        data: {
          remittedAt: now,
          remittanceTxId: cashTx.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: confirmedById,
          action: 'REMITTANCE_CONFIRM',
          entity: 'CashTransaction',
          entityId: cashTx.id,
          afterJson: {
            paymentIds: payments.map((p) => p.id),
            total,
            // Explicit: ne crée PAS de Payment SALE_RECEIPT / ne double pas le CA
            kind: 'COURIER_REMITTANCE',
          },
        },
      });

      return {
        cashTransactionId: cashTx.id,
        remittedAt: now,
        count: payments.length,
        totalAmount: total,
      };
    });
  }

  /** Rapport journalier par livreur. */
  async dailyReport(params: { date?: string; courierUserId?: string }) {
    const day = params.date ? new Date(params.date) : new Date();
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(day);
    end.setHours(23, 59, 59, 999);

    const couriers = await this.prisma.user.findMany({
      where: {
        isActive: true,
        roles: { some: { role: { code: 'DELIVERY' } } },
        ...(params.courierUserId ? { id: params.courierUserId } : {}),
      },
      select: { id: true, name: true, username: true, phone: true },
      orderBy: { name: 'asc' },
    });

    const reports = [];
    for (const courier of couriers) {
      const assignments = await this.prisma.deliveryAssignment.findMany({
        where: {
          courierUserId: courier.id,
          assignedAt: { gte: start, lte: end },
          status: { not: AssignmentStatus.REASSIGNED },
        },
        include: {
          delivery: {
            include: {
              payments: true,
              order: { select: { total: true, deliveryFee: true, number: true } },
            },
          },
        },
      });

      // Unique by delivery (réaffectations filtrées)
      const byDelivery = new Map<string, (typeof assignments)[0]>();
      for (const a of assignments) {
        if (!byDelivery.has(a.deliveryId)) byDelivery.set(a.deliveryId, a);
      }
      const unique = [...byDelivery.values()];

      let assigned = unique.length;
      let succeeded = 0;
      let failed = 0;
      let sales = 0;
      let collected = 0;
      let deliveryFees = 0;
      let remitted = 0;

      for (const a of unique) {
        const d = a.delivery;
        if (d.status === OrderStatus.DELIVERED) {
          succeeded += 1;
          sales += d.order.total;
        }
        if (
          d.status === OrderStatus.DELIVERY_FAILED ||
          d.status === OrderStatus.RETURNED_TO_STORE
        ) {
          failed += 1;
        }
        deliveryFees += d.deliveryFee;
        for (const p of d.payments) {
          // Paiements du jour pour ce livreur
          if (p.collectedById === courier.id) {
            const cAt = p.collectedAt;
            if (cAt >= start && cAt <= end) {
              collected += p.amount;
              if (p.remittedAt) remitted += p.amount;
            }
          }
        }
      }

      // Aussi compter remises confirmées ce jour même si collectées avant
      const remittedToday = await this.prisma.deliveryPayment.aggregate({
        where: {
          collectedById: courier.id,
          remittedAt: { gte: start, lte: end },
        },
        _sum: { amount: true },
      });
      const remittedDay = remittedToday._sum.amount ?? 0;

      // Reste à reverser = held non remis
      const held = await this.prisma.deliveryPayment.aggregate({
        where: {
          collectedById: courier.id,
          remittedAt: null,
        },
        _sum: { amount: true },
      });

      reports.push({
        courier,
        date: start.toISOString().slice(0, 10),
        assigned,
        succeeded,
        failed,
        sales,
        collected,
        deliveryFees,
        remitted: remittedDay,
        remainingToRemit: held._sum.amount ?? 0,
        // alias FR
        affectees: assigned,
        reussies: succeeded,
        echecs: failed,
        ventes: sales,
        encaisse: collected,
        frais: deliveryFees,
        reverse: remittedDay,
        resteAReverser: held._sum.amount ?? 0,
      });
    }

    return {
      date: start.toISOString().slice(0, 10),
      reports,
    };
  }

  // ─── Stock helpers ────────────────────────────────────────────────────────

  private async createDeliveryFromOrder(
    tx: Tx,
    order: {
      id: string;
      number: string;
      deliveryFee: number;
      deliveryAddress: string | null;
      deliveryCity: string | null;
      customerName: string | null;
      customerPhone: string | null;
      notes: string | null;
    },
  ) {
    const address = order.deliveryAddress?.trim();
    if (!address) {
      throw new BadRequestException(
        `Adresse de livraison manquante pour ${order.number}`,
      );
    }
    const trackingCode = await this.nextTrackingCode(tx);
    return tx.delivery.create({
      data: {
        orderId: order.id,
        trackingCode,
        status: OrderStatus.READY_FOR_DELIVERY,
        address,
        city: order.deliveryCity?.trim() || 'Abidjan',
        recipientName: order.customerName?.trim() || 'Client',
        recipientPhone: order.customerPhone?.trim() || '',
        deliveryFee: order.deliveryFee,
        notes: order.notes,
      },
    });
  }

  private async nextTrackingCode(tx: Tx): Promise<string> {
    const key = 'deliveries.next_seq';
    const setting = await tx.setting.findUnique({ where: { key } });
    let next = 1;
    if (setting && typeof setting.valueJson === 'number') {
      next = setting.valueJson;
    }
    await tx.setting.upsert({
      where: { key },
      create: { key, valueJson: next + 1 },
      update: { valueJson: next + 1 },
    });
    return `LIV-${String(next).padStart(6, '0')}`;
  }

  /** Livrée → consommer réservations + OUT (idempotent / anti double sortie). */
  private async consumeReservations(
    tx: Tx,
    delivery: {
      id: string;
      orderId: string;
      order: {
        id: string;
        reservations: Array<{
          id: string;
          productId: string;
          quantity: number;
          status: ReservationStatus;
        }>;
      };
    },
    userId: string,
  ) {
    const active = delivery.order.reservations.filter(
      (r) => r.status === ReservationStatus.ACTIVE,
    );
    const alreadyConsumed = delivery.order.reservations.some(
      (r) => r.status === ReservationStatus.CONSUMED,
    );

    if (alreadyConsumed && active.length === 0) {
      throw new BadRequestException(
        'Stock déjà sorti pour cette commande — double sortie refusée',
      );
    }

    // Aussi vérifier mouvements OUT existants liés à cette delivery
    const existingOut = await tx.stockMovement.count({
      where: {
        deliveryId: delivery.id,
        type: StockMovementType.OUT,
      },
    });
    if (existingOut > 0 && active.length === 0) {
      throw new BadRequestException(
        'Mouvement OUT déjà enregistré — double sortie refusée',
      );
    }

    if (active.length === 0) {
      throw new BadRequestException(
        'Aucune réservation ACTIVE à consommer pour cette livraison',
      );
    }

    for (const reservation of active) {
      const product = await tx.product.findUnique({
        where: { id: reservation.productId },
      });
      if (!product) continue;

      const previousOnHand = product.quantityOnHand;
      const previousReserved = product.quantityReserved;
      const newOnHand = previousOnHand - reservation.quantity;
      const newReserved = Math.max(0, previousReserved - reservation.quantity);

      if (newOnHand < 0) {
        throw new BadRequestException(
          `Stock physique insuffisant pour sortie (${product.name})`,
        );
      }

      await tx.product.update({
        where: { id: product.id },
        data: {
          quantityOnHand: newOnHand,
          quantityReserved: newReserved,
        },
      });

      await tx.stockReservation.update({
        where: { id: reservation.id },
        data: {
          status: ReservationStatus.CONSUMED,
          consumedAt: new Date(),
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: StockMovementType.OUT,
          quantity: reservation.quantity,
          previousOnHand,
          newOnHand,
          previousReserved,
          newReserved,
          note: 'Sortie stock — livraison effectuée',
          orderId: delivery.orderId,
          deliveryId: delivery.id,
          createdById: userId,
        },
      });
    }
  }

  /**
   * Retour boutique après échec :
   * - si réservations ACTIVE → RELEASE
   * - si déjà CONSUMED (sortie faite) → RETURN onHand
   */
  private async returnOrReleaseStock(
    tx: Tx,
    delivery: {
      id: string;
      orderId: string;
      order: {
        id: string;
        reservations: Array<{
          id: string;
          productId: string;
          quantity: number;
          status: ReservationStatus;
        }>;
      };
    },
    userId: string,
  ) {
    const active = delivery.order.reservations.filter(
      (r) => r.status === ReservationStatus.ACTIVE,
    );
    const consumed = delivery.order.reservations.filter(
      (r) => r.status === ReservationStatus.CONSUMED,
    );

    if (active.length > 0) {
      await this.releaseReservations(tx, delivery, userId);
      return;
    }

    if (consumed.length === 0) return;

    // Anti double retour
    const existingReturn = await tx.stockMovement.count({
      where: {
        deliveryId: delivery.id,
        type: StockMovementType.RETURN,
      },
    });
    if (existingReturn > 0) {
      throw new BadRequestException(
        'Retour stock déjà enregistré — double retour refusé',
      );
    }

    for (const reservation of consumed) {
      const product = await tx.product.findUnique({
        where: { id: reservation.productId },
      });
      if (!product) continue;

      const previousOnHand = product.quantityOnHand;
      const previousReserved = product.quantityReserved;
      const newOnHand = previousOnHand + reservation.quantity;

      await tx.product.update({
        where: { id: product.id },
        data: { quantityOnHand: newOnHand },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: StockMovementType.RETURN,
          quantity: reservation.quantity,
          previousOnHand,
          newOnHand,
          previousReserved,
          newReserved: previousReserved,
          note: 'Retour boutique après échec (vérifié)',
          orderId: delivery.orderId,
          deliveryId: delivery.id,
          createdById: userId,
        },
      });
    }
  }

  private async releaseReservations(
    tx: Tx,
    delivery: {
      id: string;
      orderId: string;
      order: {
        reservations: Array<{
          id: string;
          productId: string;
          quantity: number;
          status: ReservationStatus;
        }>;
      };
    },
    userId: string,
  ) {
    const active = delivery.order.reservations.filter(
      (r) => r.status === ReservationStatus.ACTIVE,
    );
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
          note: 'Libération réservation (échec / annulation livraison)',
          orderId: delivery.orderId,
          deliveryId: delivery.id,
          createdById: userId,
        },
      });
    }
  }
}
