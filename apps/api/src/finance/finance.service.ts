import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashTxType,
  ClosingStatus,
  OrderStatus,
  PaymentKind,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertDayNotClosed,
  businessDateKey,
  toBusinessDate,
} from './day-lock';
import {
  CloseDayDto,
  CreateCashTxDto,
  CreateExpenseDto,
  OpenCashDto,
  RecordPaymentDto,
} from './dto/finance.dto';

const paymentInclude = {
  order: {
    select: {
      id: true,
      number: true,
      total: true,
      status: true,
      paymentStatus: true,
      source: true,
    },
  },
  recordedBy: { select: { id: true, name: true, username: true } },
  cashTx: true,
} satisfies Prisma.PaymentInclude;

const expenseInclude = {
  category: true,
  createdBy: { select: { id: true, name: true, username: true } },
  cashTx: true,
  purchase: {
    select: {
      id: true,
      number: true,
      totalCost: true,
      amountPaid: true,
      status: true,
    },
  },
} satisfies Prisma.ExpenseInclude;

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** V1 : une seule caisse active. */
  async getActiveRegister() {
    const register = await this.prisma.cashRegister.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!register) {
      throw new BadRequestException('Aucune caisse active');
    }
    return register;
  }

  async listExpenseCategories() {
    return this.prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  // ─── Encaissements / créances ─────────────────────────────────────────────

  /**
   * Enregistre un encaissement SALE_RECEIPT (tout-ou-rien).
   * Crée Payment + CashTransaction.IN — ne touche PAS aux DeliveryPayment /
   * REMITTANCE (anti double comptage).
   */
  async recordPayment(dto: RecordPaymentDto, userId: string) {
    const register = await this.getActiveRegister();
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const businessDate = toBusinessDate(paidAt);

    return this.prisma.$transaction(async (tx) => {
      await assertDayNotClosed(tx, register.id, businessDate);

      const order = await tx.order.findUnique({ where: { id: dto.orderId } });
      if (!order) throw new NotFoundException('Commande introuvable');
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Commande annulée');
      }
      if (order.paymentStatus === PaymentStatus.PAID) {
        throw new ConflictException('Commande déjà payée');
      }
      if (order.paymentStatus === PaymentStatus.PARTIAL) {
        throw new BadRequestException(
          'Acomptes interdits en V1 — paiement tout-ou-rien',
        );
      }

      const amount = dto.amount ?? order.total;
      if (amount !== order.total) {
        throw new BadRequestException(
          `V1 tout-ou-rien : le montant doit égaler le total (${order.total} FCFA)`,
        );
      }

      const cashTx = await tx.cashTransaction.create({
        data: {
          registerId: register.id,
          type: CashTxType.IN,
          method: dto.method as PaymentMethod,
          amount,
          businessDate,
          label: `Encaissement ${order.number}`,
          createdById: userId,
        },
      });

      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          kind: PaymentKind.SALE_RECEIPT,
          method: dto.method as PaymentMethod,
          amount,
          status: PaymentStatus.PAID,
          paidAt,
          reference: dto.reference?.trim() || null,
          notes: dto.notes?.trim() || null,
          recordedById: userId,
          cashTxId: cashTx.id,
        },
        include: paymentInclude,
      });

      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: PaymentStatus.PAID },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_RECORD',
          entity: 'Payment',
          entityId: payment.id,
          afterJson: {
            orderId: order.id,
            orderNumber: order.number,
            amount,
            method: dto.method,
            kind: 'SALE_RECEIPT',
            cashTxId: cashTx.id,
          },
        },
      });

      return payment;
    });
  }

  async listPayments(params?: {
    dateFrom?: string;
    dateTo?: string;
    method?: string;
    kind?: string;
    orderId?: string;
    limit?: number;
  }) {
    const where: Prisma.PaymentWhereInput = {};
    if (params?.orderId) where.orderId = params.orderId;
    if (params?.method) where.method = params.method as PaymentMethod;
    if (params?.kind) where.kind = params.kind as PaymentKind;
    if (params?.dateFrom || params?.dateTo) {
      where.paidAt = {};
      if (params.dateFrom) {
        where.paidAt.gte = toBusinessDate(params.dateFrom);
      }
      if (params.dateTo) {
        const end = toBusinessDate(params.dateTo);
        end.setUTCHours(23, 59, 59, 999);
        where.paidAt.lte = end;
      }
    }

    return this.prisma.payment.findMany({
      where,
      include: paymentInclude,
      orderBy: { paidAt: 'desc' },
      take: Math.min(params?.limit ?? 100, 500),
    });
  }

  /** Créances : commandes non payées (hors annulées). */
  async listUnpaid(params?: { limit?: number }) {
    return this.prisma.order.findMany({
      where: {
        paymentStatus: PaymentStatus.UNPAID,
        status: { not: OrderStatus.CANCELLED },
      },
      select: {
        id: true,
        number: true,
        source: true,
        status: true,
        paymentStatus: true,
        total: true,
        customerName: true,
        customerPhone: true,
        createdAt: true,
        confirmedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(params?.limit ?? 100, 500),
    });
  }

  // ─── Dépenses ─────────────────────────────────────────────────────────────

  async createExpense(dto: CreateExpenseDto, userId: string) {
    const register = await this.getActiveRegister();
    const spentAt = dto.spentAt ? new Date(dto.spentAt) : new Date();
    const businessDate = toBusinessDate(spentAt);

    return this.prisma.$transaction(async (tx) => {
      await assertDayNotClosed(tx, register.id, businessDate);

      const category = await tx.expenseCategory.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category || !category.isActive) {
        throw new BadRequestException('Catégorie de dépense invalide');
      }

      let purchaseId: string | null = null;
      if (dto.purchaseId) {
        const purchase = await tx.purchase.findUnique({
          where: { id: dto.purchaseId },
        });
        if (!purchase) {
          throw new NotFoundException('Commande d’achat introuvable');
        }
        if (purchase.status === 'CANCELLED') {
          throw new BadRequestException('Commande d’achat annulée');
        }
        const due = purchase.totalCost - purchase.amountPaid;
        if (due <= 0) {
          throw new ConflictException(
            'Aucune dette restante — évite un double comptage dépense',
          );
        }
        if (dto.amount > due) {
          throw new BadRequestException(
            `Montant trop élevé vs dette (${due} FCFA)`,
          );
        }
        purchaseId = purchase.id;
        await tx.purchase.update({
          where: { id: purchase.id },
          data: { amountPaid: purchase.amountPaid + dto.amount },
        });
      }

      const cashTx = await tx.cashTransaction.create({
        data: {
          registerId: register.id,
          type: CashTxType.OUT,
          method: dto.method as PaymentMethod,
          amount: dto.amount,
          businessDate,
          label: purchaseId
            ? `Achat marchandises`
            : `Dépense : ${category.name}`,
          createdById: userId,
        },
      });

      const expense = await tx.expense.create({
        data: {
          categoryId: category.id,
          amount: dto.amount,
          method: dto.method as PaymentMethod,
          description: dto.description.trim(),
          receiptUrl: dto.receiptUrl?.trim() || null,
          purchaseId,
          spentAt,
          createdById: userId,
          cashTxId: cashTx.id,
        },
        include: expenseInclude,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'EXPENSE_CREATE',
          entity: 'Expense',
          entityId: expense.id,
          afterJson: {
            amount: dto.amount,
            category: category.name,
            method: dto.method,
            cashTxId: cashTx.id,
            purchaseId,
          },
        },
      });

      return expense;
    });
  }

  async listExpenses(params?: {
    dateFrom?: string;
    dateTo?: string;
    categoryId?: string;
    limit?: number;
  }) {
    const where: Prisma.ExpenseWhereInput = {};
    if (params?.categoryId) where.categoryId = params.categoryId;
    if (params?.dateFrom || params?.dateTo) {
      where.spentAt = {};
      if (params.dateFrom) where.spentAt.gte = toBusinessDate(params.dateFrom);
      if (params.dateTo) {
        const end = toBusinessDate(params.dateTo);
        end.setUTCHours(23, 59, 59, 999);
        where.spentAt.lte = end;
      }
    }

    return this.prisma.expense.findMany({
      where,
      include: expenseInclude,
      orderBy: { spentAt: 'desc' },
      take: Math.min(params?.limit ?? 100, 500),
    });
  }

  // ─── Caisse ───────────────────────────────────────────────────────────────

  async openCash(dto: OpenCashDto, userId: string) {
    const register = await this.getActiveRegister();
    const businessDate = toBusinessDate(dto.businessDate);

    return this.prisma.$transaction(async (tx) => {
      await assertDayNotClosed(tx, register.id, businessDate);

      const existing = await tx.cashTransaction.findFirst({
        where: {
          registerId: register.id,
          businessDate,
          type: CashTxType.OPENING,
        },
      });
      if (existing) {
        throw new ConflictException(
          `Ouverture déjà enregistrée pour ${businessDateKey(businessDate)}`,
        );
      }

      const txRow = await tx.cashTransaction.create({
        data: {
          registerId: register.id,
          type: CashTxType.OPENING,
          method: PaymentMethod.CASH,
          amount: dto.amount,
          businessDate,
          label: dto.label?.trim() || 'Ouverture de caisse',
          createdById: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_OPEN',
          entity: 'CashTransaction',
          entityId: txRow.id,
          afterJson: { amount: dto.amount, businessDate: businessDateKey(businessDate) },
        },
      });

      return txRow;
    });
  }

  async createManualCashTx(dto: CreateCashTxDto, userId: string) {
    const register = await this.getActiveRegister();
    const businessDate = toBusinessDate(dto.businessDate);

    return this.prisma.$transaction(async (tx) => {
      await assertDayNotClosed(tx, register.id, businessDate);

      const type = dto.type === 'IN' ? CashTxType.IN : CashTxType.OUT;
      const row = await tx.cashTransaction.create({
        data: {
          registerId: register.id,
          type,
          method: (dto.method as PaymentMethod) || PaymentMethod.CASH,
          amount: dto.amount,
          businessDate,
          label: dto.label?.trim() || (type === CashTxType.IN ? 'Entrée caisse' : 'Sortie caisse'),
          createdById: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: type === CashTxType.IN ? 'CASH_IN' : 'CASH_OUT',
          entity: 'CashTransaction',
          entityId: row.id,
          afterJson: { amount: dto.amount, type, method: dto.method ?? 'CASH' },
        },
      });

      return row;
    });
  }

  async listCashTransactions(params?: {
    dateFrom?: string;
    dateTo?: string;
    type?: string;
    limit?: number;
  }) {
    const register = await this.getActiveRegister();
    const where: Prisma.CashTransactionWhereInput = {
      registerId: register.id,
    };
    if (params?.type) where.type = params.type as CashTxType;
    if (params?.dateFrom || params?.dateTo) {
      where.businessDate = {};
      if (params.dateFrom) {
        where.businessDate.gte = toBusinessDate(params.dateFrom);
      }
      if (params.dateTo) {
        where.businessDate.lte = toBusinessDate(params.dateTo);
      }
    }

    return this.prisma.cashTransaction.findMany({
      where,
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
      orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(params?.limit ?? 200, 500),
    });
  }

  async getCashStatus(date?: string) {
    const register = await this.getActiveRegister();
    const day = toBusinessDate(date);
    const summary = await this.buildDaySummary(register.id, day);
    const closing = await this.prisma.dailyClosing.findUnique({
      where: {
        registerId_businessDate: { registerId: register.id, businessDate: day },
      },
    });

    return {
      register,
      businessDate: businessDateKey(day),
      locked: closing?.status === ClosingStatus.CLOSED,
      closingStatus: closing?.status ?? null,
      ...summary,
    };
  }

  // ─── Bilan A–E / clôture ──────────────────────────────────────────────────

  /**
   * Agrégats journée :
   * A ouverture · B encaissements directs (IN hors remises liées) · C reversements
   * · D dépenses (OUT liées expenses + OUT manuels) · E = A+B+C−D
   *
   * Important : REMITTANCE n’entre ni dans le CA ni dans B — uniquement C.
   */
  private async buildDaySummary(registerId: string, day: Date) {
    const txs = await this.prisma.cashTransaction.findMany({
      where: { registerId, businessDate: day },
    });

    const opening = txs
      .filter((t) => t.type === CashTxType.OPENING)
      .reduce((s, t) => s + t.amount, 0);

    const remittances = txs
      .filter((t) => t.type === CashTxType.REMITTANCE)
      .reduce((s, t) => s + t.amount, 0);

    const directReceipts = txs
      .filter((t) => t.type === CashTxType.IN)
      .reduce((s, t) => s + t.amount, 0);

    const expensesTotal = txs
      .filter(
        (t) =>
          t.type === CashTxType.OUT || t.type === CashTxType.CLOSING_ADJUST,
      )
      .reduce((s, t) => s + t.amount, 0);

    const expectedBalance =
      opening + directReceipts + remittances - expensesTotal;

    const byMethod: Record<string, { in: number; out: number; remittance: number }> =
      {};
    for (const t of txs) {
      const m = t.method || 'OTHER';
      if (!byMethod[m]) byMethod[m] = { in: 0, out: 0, remittance: 0 };
      if (t.type === CashTxType.IN || t.type === CashTxType.OPENING) {
        byMethod[m].in += t.amount;
      } else if (t.type === CashTxType.REMITTANCE) {
        byMethod[m].remittance += t.amount;
      } else if (t.type === CashTxType.OUT || t.type === CashTxType.CLOSING_ADJUST) {
        byMethod[m].out += t.amount;
      }
    }

    // Ventes du jour (CA) — distinct des encaissements
    const dayStart = new Date(day);
    const dayEnd = new Date(day);
    dayEnd.setUTCHours(23, 59, 59, 999);

    const caOrders = await this.prisma.order.findMany({
      where: {
        status: { not: OrderStatus.CANCELLED },
        OR: [
          { paymentStatus: PaymentStatus.PAID, updatedAt: { gte: dayStart, lte: dayEnd } },
          {
            status: OrderStatus.DELIVERED,
            delivery: { deliveredAt: { gte: dayStart, lte: dayEnd } },
          },
        ],
      },
      select: {
        id: true,
        number: true,
        source: true,
        total: true,
        paymentStatus: true,
        status: true,
        items: { select: { lineTotal: true, quantity: true, product: { select: { costPrice: true } } } },
      },
    });

    // Dédupliquer (payé + livré même jour)
    const seen = new Set<string>();
    const uniqueOrders = caOrders.filter((o) => {
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    });

    const salesBySource: Record<string, number> = {
      PHONE: 0,
      TIKTOK_LIVE: 0,
      IN_STORE: 0,
    };
    let salesTotal = 0;
    let costTotal = 0;
    for (const o of uniqueOrders) {
      salesBySource[o.source] = (salesBySource[o.source] || 0) + o.total;
      salesTotal += o.total;
      for (const item of o.items) {
        costTotal += item.quantity * item.product.costPrice;
      }
    }

    const saleReceipts = await this.prisma.payment.aggregate({
      where: {
        kind: PaymentKind.SALE_RECEIPT,
        paidAt: { gte: dayStart, lte: dayEnd },
      },
      _sum: { amount: true },
    });

    const unpaidCount = await this.prisma.order.count({
      where: {
        paymentStatus: PaymentStatus.UNPAID,
        status: { not: OrderStatus.CANCELLED },
      },
    });

    return {
      A_openingBalance: opening,
      B_directReceipts: directReceipts,
      C_remittances: remittances,
      D_expenses: expensesTotal,
      E_expectedBalance: expectedBalance,
      sales: {
        total: salesTotal,
        bySource: salesBySource,
        costTotal,
        margin: salesTotal - costTotal,
        orderCount: uniqueOrders.length,
      },
      encaissements: {
        saleReceipts: saleReceipts._sum.amount ?? 0,
        /** Reversements = entrée caisse, PAS une nouvelle vente */
        remittances,
        note: 'Les reversements livreurs n’augmentent pas le CA',
      },
      unpaidOpenCount: unpaidCount,
      byMethod,
      transactionCount: txs.length,
    };
  }

  async previewClosing(date?: string) {
    const register = await this.getActiveRegister();
    const day = toBusinessDate(date);
    const summary = await this.buildDaySummary(register.id, day);
    const existing = await this.prisma.dailyClosing.findUnique({
      where: {
        registerId_businessDate: { registerId: register.id, businessDate: day },
      },
      include: {
        closedBy: { select: { id: true, name: true, username: true } },
      },
    });

    return {
      register,
      businessDate: businessDateKey(day),
      existing,
      ...summary,
    };
  }

  async closeDay(dto: CloseDayDto, userId: string) {
    const register = await this.getActiveRegister();
    const day = toBusinessDate(dto.businessDate);
    const summary = await this.buildDaySummary(register.id, day);
    const variance = dto.countedBalance - summary.E_expectedBalance;

    if (variance !== 0 && !dto.notes?.trim()) {
      throw new BadRequestException(
        'Commentaire obligatoire lorsque l’écart de caisse est non nul',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.dailyClosing.findUnique({
        where: {
          registerId_businessDate: {
            registerId: register.id,
            businessDate: day,
          },
        },
      });
      if (existing?.status === ClosingStatus.CLOSED) {
        throw new ConflictException(
          `Journée ${businessDateKey(day)} déjà clôturée`,
        );
      }

      const breakdown = {
        A: summary.A_openingBalance,
        B: summary.B_directReceipts,
        C: summary.C_remittances,
        D: summary.D_expenses,
        E: summary.E_expectedBalance,
        sales: summary.sales,
        encaissements: summary.encaissements,
        byMethod: summary.byMethod,
        countedBalance: dto.countedBalance,
        variance,
      };

      const closing = existing
        ? await tx.dailyClosing.update({
            where: { id: existing.id },
            data: {
              status: ClosingStatus.CLOSED,
              openingBalance: summary.A_openingBalance,
              directReceipts: summary.B_directReceipts,
              remittances: summary.C_remittances,
              expensesTotal: summary.D_expenses,
              expectedBalance: summary.E_expectedBalance,
              countedBalance: dto.countedBalance,
              variance,
              breakdownJson: breakdown,
              notes: dto.notes?.trim() || null,
              closedById: userId,
              closedAt: new Date(),
            },
          })
        : await tx.dailyClosing.create({
            data: {
              registerId: register.id,
              businessDate: day,
              status: ClosingStatus.CLOSED,
              openingBalance: summary.A_openingBalance,
              directReceipts: summary.B_directReceipts,
              remittances: summary.C_remittances,
              expensesTotal: summary.D_expenses,
              expectedBalance: summary.E_expectedBalance,
              countedBalance: dto.countedBalance,
              variance,
              breakdownJson: breakdown,
              notes: dto.notes?.trim() || null,
              closedById: userId,
              closedAt: new Date(),
            },
          });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'CLOSE_DAY',
          entity: 'DailyClosing',
          entityId: closing.id,
          afterJson: {
            businessDate: businessDateKey(day),
            expectedBalance: summary.E_expectedBalance,
            countedBalance: dto.countedBalance,
            variance,
          },
        },
      });

      return closing;
    });
  }

  async listClosings(params?: {
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  }) {
    const register = await this.getActiveRegister();
    const where: Prisma.DailyClosingWhereInput = {
      registerId: register.id,
    };
    if (params?.dateFrom || params?.dateTo) {
      where.businessDate = {};
      if (params.dateFrom) {
        where.businessDate.gte = toBusinessDate(params.dateFrom);
      }
      if (params.dateTo) {
        where.businessDate.lte = toBusinessDate(params.dateTo);
      }
    }

    return this.prisma.dailyClosing.findMany({
      where,
      include: {
        closedBy: { select: { id: true, name: true, username: true } },
      },
      orderBy: { businessDate: 'desc' },
      take: Math.min(params?.limit ?? 60, 365),
    });
  }

  async getClosing(idOrDate: string) {
    const register = await this.getActiveRegister();
    const byId = await this.prisma.dailyClosing.findUnique({
      where: { id: idOrDate },
      include: {
        closedBy: { select: { id: true, name: true, username: true } },
        register: true,
      },
    });
    if (byId) return byId;

    const day = toBusinessDate(idOrDate);
    const byDate = await this.prisma.dailyClosing.findUnique({
      where: {
        registerId_businessDate: {
          registerId: register.id,
          businessDate: day,
        },
      },
      include: {
        closedBy: { select: { id: true, name: true, username: true } },
        register: true,
      },
    });
    if (!byDate) throw new NotFoundException('Clôture introuvable');
    return byDate;
  }

  // ─── Dashboard ────────────────────────────────────────────────────────────

  /**
   * Métriques réelles (pas de mock) :
   * CA = payé OU livré ; recettes = SALE_RECEIPT ; caisse E ; stocks alertes ;
   * commandes / livraisons période. Remittances exclus du CA.
   */
  async dashboard(params?: { dateFrom?: string; dateTo?: string }) {
    const register = await this.getActiveRegister();
    const to = toBusinessDate(params?.dateTo);
    const from = params?.dateFrom
      ? toBusinessDate(params.dateFrom)
      : new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate() - 13));

    const fromStart = new Date(from);
    const toEnd = new Date(to);
    toEnd.setUTCHours(23, 59, 59, 999);

    const [
      paidOrders,
      deliveredOrders,
      salePayments,
      remittanceSum,
      expensesSum,
      ordersCount,
      deliveriesActive,
      lowStock,
      outOfStock,
      unpaid,
      todayStatus,
    ] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          paymentStatus: PaymentStatus.PAID,
          status: { not: OrderStatus.CANCELLED },
          updatedAt: { gte: fromStart, lte: toEnd },
        },
        select: {
          id: true,
          total: true,
          source: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.order.findMany({
        where: {
          status: OrderStatus.DELIVERED,
          paymentStatus: { not: PaymentStatus.PAID },
          delivery: { deliveredAt: { gte: fromStart, lte: toEnd } },
        },
        select: {
          id: true,
          total: true,
          source: true,
          delivery: { select: { deliveredAt: true } },
        },
      }),
      this.prisma.payment.findMany({
        where: {
          kind: PaymentKind.SALE_RECEIPT,
          paidAt: { gte: fromStart, lte: toEnd },
        },
        select: { amount: true, method: true, paidAt: true },
      }),
      this.prisma.cashTransaction.aggregate({
        where: {
          registerId: register.id,
          type: CashTxType.REMITTANCE,
          businessDate: { gte: from, lte: to },
        },
        _sum: { amount: true },
      }),
      this.prisma.expense.aggregate({
        where: { spentAt: { gte: fromStart, lte: toEnd } },
        _sum: { amount: true },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: { createdAt: { gte: fromStart, lte: toEnd } },
        _count: { _all: true },
      }),
      this.prisma.delivery.count({
        where: {
          status: {
            in: [
              OrderStatus.ASSIGNED,
              OrderStatus.OUT_FOR_DELIVERY,
              OrderStatus.DELIVERY_FAILED,
            ],
          },
        },
      }),
      this.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count FROM "Product"
        WHERE "isActive" = true
          AND ("quantityOnHand" - "quantityReserved") <= "lowStockThreshold"
          AND ("quantityOnHand" - "quantityReserved") > 0
      `,
      this.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count FROM "Product"
        WHERE "isActive" = true
          AND ("quantityOnHand" - "quantityReserved") <= 0
      `,
      this.prisma.order.count({
        where: {
          paymentStatus: PaymentStatus.UNPAID,
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.getCashStatus(businessDateKey(to)),
    ]);

    const caMap = new Map<string, { total: number; source: string; day: string }>();
    for (const o of paidOrders) {
      const day = businessDateKey(o.updatedAt);
      caMap.set(o.id, { total: o.total, source: o.source, day });
    }
    for (const o of deliveredOrders) {
      if (caMap.has(o.id)) continue;
      const day = o.delivery?.deliveredAt
        ? businessDateKey(o.delivery.deliveredAt)
        : businessDateKey(to);
      caMap.set(o.id, { total: o.total, source: o.source, day });
    }

    let caTotal = 0;
    const caBySource: Record<string, number> = {
      PHONE: 0,
      TIKTOK_LIVE: 0,
      IN_STORE: 0,
    };
    const caByDay: Record<string, number> = {};
    for (const v of caMap.values()) {
      caTotal += v.total;
      caBySource[v.source] = (caBySource[v.source] || 0) + v.total;
      caByDay[v.day] = (caByDay[v.day] || 0) + v.total;
    }

    const receiptsTotal = salePayments.reduce((s, p) => s + p.amount, 0);
    const receiptsByMethod: Record<string, number> = {};
    const receiptsByDay: Record<string, number> = {};
    for (const p of salePayments) {
      receiptsByMethod[p.method] = (receiptsByMethod[p.method] || 0) + p.amount;
      const d = businessDateKey(p.paidAt);
      receiptsByDay[d] = (receiptsByDay[d] || 0) + p.amount;
    }

    const remittancesTotal = remittanceSum._sum.amount ?? 0;
    const expensesTotal = expensesSum._sum.amount ?? 0;

    // Séries quotidiennes continues
    const series: Array<{
      date: string;
      ca: number;
      encaissements: number;
      remittances: number;
      depenses: number;
    }> = [];
    for (
      let t = from.getTime();
      t <= to.getTime();
      t += 24 * 60 * 60 * 1000
    ) {
      const d = businessDateKey(new Date(t));
      series.push({
        date: d,
        ca: caByDay[d] || 0,
        encaissements: receiptsByDay[d] || 0,
        remittances: 0,
        depenses: 0,
      });
    }

    // Remplir remises / dépenses par jour
    const remitByDay = await this.prisma.cashTransaction.groupBy({
      by: ['businessDate'],
      where: {
        registerId: register.id,
        type: CashTxType.REMITTANCE,
        businessDate: { gte: from, lte: to },
      },
      _sum: { amount: true },
    });
    const expByDay = await this.prisma.expense.findMany({
      where: { spentAt: { gte: fromStart, lte: toEnd } },
      select: { amount: true, spentAt: true },
    });
    const remitMap: Record<string, number> = {};
    for (const r of remitByDay) {
      remitMap[businessDateKey(r.businessDate)] = r._sum.amount ?? 0;
    }
    const expMap: Record<string, number> = {};
    for (const e of expByDay) {
      const d = businessDateKey(e.spentAt);
      expMap[d] = (expMap[d] || 0) + e.amount;
    }
    for (const row of series) {
      row.remittances = remitMap[row.date] || 0;
      row.depenses = expMap[row.date] || 0;
    }

    return {
      period: {
        from: businessDateKey(from),
        to: businessDateKey(to),
      },
      /** CA = payé OU livré — hors annulées ; hors reversements */
      ca: {
        total: caTotal,
        bySource: caBySource,
        orderCount: caMap.size,
      },
      /** Recettes encaissées (SALE_RECEIPT) — impayés exclus */
      encaissements: {
        total: receiptsTotal,
        byMethod: receiptsByMethod,
      },
      /** Entrées caisse livreurs — ne double pas le CA */
      remittances: {
        total: remittancesTotal,
        doublesCa: false,
      },
      depenses: { total: expensesTotal },
      resultat: {
        /** Marge approximative période : CA − dépenses (coût produit non déduit ici au dashboard) */
        encaissementsMoinsDepenses: receiptsTotal - expensesTotal,
        caMoinsDepenses: caTotal - expensesTotal,
      },
      caisse: {
        businessDate: todayStatus.businessDate,
        expectedBalance: todayStatus.E_expectedBalance,
        locked: todayStatus.locked,
        A: todayStatus.A_openingBalance,
        B: todayStatus.B_directReceipts,
        C: todayStatus.C_remittances,
        D: todayStatus.D_expenses,
        E: todayStatus.E_expectedBalance,
      },
      commandes: {
        byStatus: Object.fromEntries(
          ordersCount.map((g) => [g.status, g._count._all]),
        ),
        unpaidOpen: unpaid,
      },
      livraisons: { active: deliveriesActive },
      stocks: {
        lowStock: Number(lowStock[0]?.count ?? 0),
        outOfStock: Number(outOfStock[0]?.count ?? 0),
      },
      series,
      distinctions: {
        ventes: 'CA = commandes payées ou livrées',
        encaissements: 'Argent reçu (SALE_RECEIPT) — impayé ≠ recette',
        benefice: 'Résultat = encaissements − dépenses (marge produit dans bilan jour)',
        remittances: 'Reversement livreur = entrée caisse C, pas une nouvelle vente',
      },
    };
  }
}
