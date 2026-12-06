import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashTxType,
  PaymentMethod,
  Prisma,
  PurchaseStatus,
  StockMovementType,
} from '@prisma/client';
import { PURCHASE_TRANSITIONS } from '@eclat-plus/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertDayNotClosed,
  toBusinessDate,
} from '../finance/day-lock';
import {
  CreatePurchaseDto,
  PayPurchaseDto,
  ReceivePurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';

type Tx = Prisma.TransactionClient;

const purchaseInclude = {
  supplier: {
    select: { id: true, name: true, phone: true, email: true },
  },
  createdBy: { select: { id: true, name: true, username: true } },
  items: {
    include: {
      product: {
        select: {
          id: true,
          sku: true,
          name: true,
          quantityOnHand: true,
          quantityReserved: true,
          costPrice: true,
        },
      },
    },
  },
  stockMovements: {
    orderBy: { createdAt: 'desc' as const },
    take: 50,
  },
  expenses: {
    orderBy: { spentAt: 'desc' as const },
    include: { category: true },
  },
} satisfies Prisma.PurchaseInclude;

function presentPurchase<T extends { totalCost: number; amountPaid: number }>(
  purchase: T,
) {
  return {
    ...purchase,
    amountDue: Math.max(0, purchase.totalCost - purchase.amountPaid),
  };
}

@Injectable()
export class PurchasesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: {
    supplierId?: string;
    status?: string;
    unpaidOnly?: boolean;
    limit?: number;
  }) {
    const where: Prisma.PurchaseWhereInput = {};
    if (params?.supplierId) where.supplierId = params.supplierId;
    if (params?.status) {
      where.status = params.status as PurchaseStatus;
    } else if (params?.unpaidOnly) {
      where.status = { not: PurchaseStatus.CANCELLED };
    }

    const rows = await this.prisma.purchase.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true, username: true } },
        items: true,
        _count: { select: { expenses: true, stockMovements: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(params?.limit ?? 100, 500),
    });

    const presented = rows.map(presentPurchase);
    if (params?.unpaidOnly) {
      return presented.filter((p) => p.amountDue > 0);
    }
    return presented;
  }

  /** Synthèse dettes fournisseurs (montant dû / payé). */
  async debtsSummary() {
    const purchases = await this.prisma.purchase.findMany({
      where: { status: { not: PurchaseStatus.CANCELLED } },
      select: {
        id: true,
        number: true,
        supplierId: true,
        totalCost: true,
        amountPaid: true,
        status: true,
        receivedAt: true,
        supplier: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const open = purchases
      .map(presentPurchase)
      .filter((p) => p.amountDue > 0);

    const bySupplierMap = new Map<
      string,
      {
        supplier: { id: string; name: string; phone: string | null };
        totalCost: number;
        amountPaid: number;
        amountDue: number;
        purchaseCount: number;
      }
    >();

    for (const p of open) {
      const cur = bySupplierMap.get(p.supplierId) || {
        supplier: p.supplier,
        totalCost: 0,
        amountPaid: 0,
        amountDue: 0,
        purchaseCount: 0,
      };
      cur.totalCost += p.totalCost;
      cur.amountPaid += p.amountPaid;
      cur.amountDue += p.amountDue;
      cur.purchaseCount += 1;
      bySupplierMap.set(p.supplierId, cur);
    }

    return {
      totals: {
        amountDue: open.reduce((s, p) => s + p.amountDue, 0),
        amountPaid: open.reduce((s, p) => s + p.amountPaid, 0),
        totalCost: open.reduce((s, p) => s + p.totalCost, 0),
        purchaseCount: open.length,
      },
      bySupplier: [...bySupplierMap.values()].sort(
        (a, b) => b.amountDue - a.amountDue,
      ),
      purchases: open,
    };
  }

  async get(id: string) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: purchaseInclude,
    });
    if (!purchase) throw new NotFoundException('Commande d’achat introuvable');
    return presentPurchase(purchase);
  }

  async create(dto: CreatePurchaseDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({
        where: { id: dto.supplierId },
      });
      if (!supplier || !supplier.isActive) {
        throw new BadRequestException('Fournisseur invalide ou inactif');
      }

      const lines = await this.resolveLines(tx, dto.items);
      const totalCost = lines.reduce((s, l) => s + l.lineTotal, 0);
      const number = await this.nextPurchaseNumber(tx);
      const status = dto.markOrdered
        ? PurchaseStatus.ORDERED
        : PurchaseStatus.DRAFT;

      const purchase = await tx.purchase.create({
        data: {
          number,
          supplierId: supplier.id,
          status,
          totalCost,
          amountPaid: 0,
          notes: dto.notes?.trim() || null,
          orderedAt: status === PurchaseStatus.ORDERED ? new Date() : null,
          createdById: userId,
          items: {
            create: lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              unitCost: l.unitCost,
              lineTotal: l.lineTotal,
            })),
          },
        },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_CREATE',
          entity: 'Purchase',
          entityId: purchase.id,
          afterJson: {
            number,
            status,
            totalCost,
            supplierId: supplier.id,
            itemCount: lines.length,
          },
        },
      });

      return presentPurchase(purchase);
    });
  }

  async update(id: string, dto: UpdatePurchaseDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) throw new NotFoundException('Commande d’achat introuvable');
      if (existing.status !== PurchaseStatus.DRAFT) {
        throw new BadRequestException(
          'Seuls les brouillons peuvent être modifiés',
        );
      }

      if (dto.supplierId) {
        const supplier = await tx.supplier.findUnique({
          where: { id: dto.supplierId },
        });
        if (!supplier || !supplier.isActive) {
          throw new BadRequestException('Fournisseur invalide ou inactif');
        }
      }

      let totalCost = existing.totalCost;
      if (dto.items) {
        const lines = await this.resolveLines(tx, dto.items);
        totalCost = lines.reduce((s, l) => s + l.lineTotal, 0);
        await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
        await tx.purchaseItem.createMany({
          data: lines.map((l) => ({
            purchaseId: id,
            productId: l.productId,
            quantity: l.quantity,
            unitCost: l.unitCost,
            lineTotal: l.lineTotal,
          })),
        });
      }

      const purchase = await tx.purchase.update({
        where: { id },
        data: {
          ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          totalCost,
        },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_UPDATE',
          entity: 'Purchase',
          entityId: id,
          beforeJson: { totalCost: existing.totalCost },
          afterJson: { totalCost },
        },
      });

      return presentPurchase(purchase);
    });
  }

  async markOrdered(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Commande d’achat introuvable');
      this.assertTransition(existing.status, PurchaseStatus.ORDERED);

      const purchase = await tx.purchase.update({
        where: { id },
        data: {
          status: PurchaseStatus.ORDERED,
          orderedAt: existing.orderedAt ?? new Date(),
        },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_ORDER',
          entity: 'Purchase',
          entityId: id,
          afterJson: { status: PurchaseStatus.ORDERED },
        },
      });

      return presentPurchase(purchase);
    });
  }

  /**
   * Réception marchandises → entrées stock transactionnelles (IN) liées à l’achat.
   * Pas de stock négatif (IN uniquement). Idempotent : refuse si déjà RECEIVED.
   */
  async receive(id: string, dto: ReceivePurchaseDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) throw new NotFoundException('Commande d’achat introuvable');
      if (existing.status === PurchaseStatus.RECEIVED) {
        throw new ConflictException('Commande déjà réceptionnée');
      }
      this.assertTransition(existing.status, PurchaseStatus.RECEIVED);
      if (existing.items.length === 0) {
        throw new BadRequestException('Aucune ligne à réceptionner');
      }

      const receivedAt = dto.receivedAt ? new Date(dto.receivedAt) : new Date();
      const noteBase =
        dto.note?.trim() || `Réception ${existing.number}`;

      for (const item of existing.items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
        });
        if (!product) {
          throw new NotFoundException(`Produit ${item.productId} introuvable`);
        }
        if (!product.isActive) {
          throw new BadRequestException(`Produit inactif : ${product.sku}`);
        }

        const previousOnHand = product.quantityOnHand;
        const previousReserved = product.quantityReserved;
        const newOnHand = previousOnHand + item.quantity;

        if (newOnHand - previousReserved < 0) {
          throw new BadRequestException(
            'Opération conduirait à un stock négatif',
          );
        }

        await tx.product.update({
          where: { id: product.id },
          data: {
            quantityOnHand: newOnHand,
            costPrice: item.unitCost,
            preferredSupplierId: existing.supplierId,
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            type: StockMovementType.IN,
            quantity: item.quantity,
            previousOnHand,
            newOnHand,
            previousReserved,
            newReserved: previousReserved,
            note: noteBase,
            purchaseId: existing.id,
            createdById: userId,
          },
        });
      }

      const purchase = await tx.purchase.update({
        where: { id },
        data: {
          status: PurchaseStatus.RECEIVED,
          receivedAt,
          orderedAt: existing.orderedAt ?? receivedAt,
        },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_RECEIVE',
          entity: 'Purchase',
          entityId: id,
          afterJson: {
            status: PurchaseStatus.RECEIVED,
            itemCount: existing.items.length,
            totalCost: existing.totalCost,
            amountDue: existing.totalCost - existing.amountPaid,
          },
        },
      });

      return presentPurchase(purchase);
    });
  }

  async cancel(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Commande d’achat introuvable');
      this.assertTransition(existing.status, PurchaseStatus.CANCELLED);

      const purchase = await tx.purchase.update({
        where: { id },
        data: { status: PurchaseStatus.CANCELLED },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_CANCEL',
          entity: 'Purchase',
          entityId: id,
          beforeJson: { status: existing.status },
          afterJson: { status: PurchaseStatus.CANCELLED },
        },
      });

      return presentPurchase(purchase);
    });
  }

  /**
   * Paiement fournisseur : met à jour amountPaid / dette.
   * Option recordExpense → une seule CashTransaction.OUT + Expense.purchaseId
   * (pas de double comptage : un paiement = une dépense au plus).
   */
  async pay(id: string, dto: PayPurchaseDto, userId: string) {
    const register = await this.prisma.cashRegister.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!register) throw new BadRequestException('Aucune caisse active');

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const businessDate = toBusinessDate(paidAt);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { id },
        include: { expenses: true },
      });
      if (!existing) throw new NotFoundException('Commande d’achat introuvable');
      if (existing.status === PurchaseStatus.CANCELLED) {
        throw new BadRequestException('Commande annulée');
      }

      const amountDue = existing.totalCost - existing.amountPaid;
      if (amountDue <= 0) {
        throw new ConflictException('Aucune dette restante sur cet achat');
      }
      if (dto.amount > amountDue) {
        throw new BadRequestException(
          `Montant trop élevé (reste dû : ${amountDue} FCFA)`,
        );
      }

      let expenseId: string | null = null;
      let cashTxId: string | null = null;

      if (dto.recordExpense) {
        await assertDayNotClosed(tx, register.id, businessDate);

        if (!dto.categoryId) {
          throw new BadRequestException(
            'categoryId requis lorsque recordExpense=true',
          );
        }
        const category = await tx.expenseCategory.findUnique({
          where: { id: dto.categoryId },
        });
        if (!category || !category.isActive) {
          throw new BadRequestException('Catégorie de dépense invalide');
        }

        const cashTx = await tx.cashTransaction.create({
          data: {
            registerId: register.id,
            type: CashTxType.OUT,
            method: dto.method as PaymentMethod,
            amount: dto.amount,
            businessDate,
            label: `Achat ${existing.number}`,
            createdById: userId,
          },
        });
        cashTxId = cashTx.id;

        const expense = await tx.expense.create({
          data: {
            categoryId: category.id,
            amount: dto.amount,
            method: dto.method as PaymentMethod,
            description:
              dto.description?.trim() ||
              `Paiement fournisseur ${existing.number}`,
            receiptUrl: dto.receiptUrl?.trim() || null,
            purchaseId: existing.id,
            spentAt: paidAt,
            createdById: userId,
            cashTxId: cashTx.id,
          },
        });
        expenseId = expense.id;
      }

      const amountPaid = existing.amountPaid + dto.amount;
      const purchase = await tx.purchase.update({
        where: { id },
        data: { amountPaid },
        include: purchaseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PURCHASE_PAY',
          entity: 'Purchase',
          entityId: id,
          afterJson: {
            amount: dto.amount,
            method: dto.method,
            amountPaid,
            amountDue: purchase.totalCost - amountPaid,
            expenseId,
            cashTxId,
            recordExpense: Boolean(dto.recordExpense),
          },
        },
      });

      return presentPurchase(purchase);
    });
  }

  private assertTransition(from: PurchaseStatus, to: PurchaseStatus) {
    const allowed = PURCHASE_TRANSITIONS[from] || [];
    if (!allowed.includes(to)) {
      throw new BadRequestException(
        `Transition interdite : ${from} → ${to}`,
      );
    }
  }

  private async resolveLines(
    tx: Tx,
    items: Array<{ productId: string; quantity: number; unitCost: number }>,
  ) {
    const lines: Array<{
      productId: string;
      quantity: number;
      unitCost: number;
      lineTotal: number;
    }> = [];
    const seen = new Set<string>();

    for (const item of items) {
      if (seen.has(item.productId)) {
        throw new BadRequestException(
          'Produit en double dans les lignes — fusionnez les quantités',
        );
      }
      seen.add(item.productId);

      const product = await tx.product.findUnique({
        where: { id: item.productId },
      });
      if (!product || !product.isActive) {
        throw new BadRequestException(
          `Produit invalide : ${item.productId}`,
        );
      }
      lines.push({
        productId: product.id,
        quantity: item.quantity,
        unitCost: item.unitCost,
        lineTotal: item.quantity * item.unitCost,
      });
    }
    return lines;
  }

  private async nextPurchaseNumber(tx: Tx): Promise<string> {
    const key = 'purchases.next_seq';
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

    return `ACH-${String(next).padStart(6, '0')}`;
  }
}
