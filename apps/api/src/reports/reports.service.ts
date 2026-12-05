import { BadRequestException, Injectable } from '@nestjs/common';
import {
  CashTxType,
  OrderStatus,
  PaymentKind,
  PaymentStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { businessDateKey } from '../finance/day-lock';
import {
  iterateBusinessDays,
  resolvePeriod,
  type ResolvedPeriod,
} from './period';

export const REPORT_KINDS = [
  'bilan',
  'ventes',
  'encaissements',
  'depenses',
  'benefices',
  'stocks',
  'top_produits',
  'commandes',
  'livraisons',
  'par_livreur',
  'impayes',
] as const;

export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_KIND_META: Array<{
  id: ReportKind;
  label: string;
  description: string;
}> = [
  {
    id: 'bilan',
    label: 'Bilan période',
    description: 'Agrégats A–E + CA / encaissements (jour, semaine, mois, année)',
  },
  {
    id: 'ventes',
    label: 'Ventes (CA)',
    description: 'Commandes payées ou livrées — hors annulées',
  },
  {
    id: 'encaissements',
    label: 'Encaissements',
    description: 'Recettes SALE_RECEIPT (impayés exclus)',
  },
  {
    id: 'depenses',
    label: 'Dépenses',
    description: 'Dépenses par catégorie et moyen',
  },
  {
    id: 'benefices',
    label: 'Bénéfices / résultat',
    description: 'Encaissements − dépenses ; marge produit estimée',
  },
  {
    id: 'stocks',
    label: 'Stocks',
    description: 'Niveaux, alertes, valeur stock',
  },
  {
    id: 'top_produits',
    label: 'Top produits',
    description: 'Meilleures ventes sur la période',
  },
  {
    id: 'commandes',
    label: 'Commandes',
    description: 'Volumes et totaux par statut / source',
  },
  {
    id: 'livraisons',
    label: 'Livraisons',
    description: 'Pipeline et résultats livraisons',
  },
  {
    id: 'par_livreur',
    label: 'Par livreur',
    description: 'Affectations, collectes, reversements par livreur',
  },
  {
    id: 'impayes',
    label: 'Impayés',
    description: 'Créances ouvertes (≠ recettes)',
  },
];

export type ReportQuery = {
  type: string;
  period?: string;
  dateFrom?: string;
  dateTo?: string;
  anchor?: string;
  limit?: number;
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
  ) {}

  listKinds() {
    return {
      kinds: REPORT_KIND_META,
      periods: [
        { id: 'day', label: 'Jour' },
        { id: 'week', label: 'Semaine' },
        { id: 'month', label: 'Mois' },
        { id: 'year', label: 'Année' },
        { id: 'custom', label: 'Personnalisé' },
      ],
      formats: ['json', 'pdf', 'xlsx'],
      roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTANT'],
    };
  }

  private parseKind(type: string): ReportKind {
    const t = type?.toLowerCase() as ReportKind;
    if (!REPORT_KINDS.includes(t)) {
      throw new BadRequestException(
        `Type de rapport invalide. Attendus : ${REPORT_KINDS.join(', ')}`,
      );
    }
    return t;
  }

  async getReport(query: ReportQuery) {
    const kind = this.parseKind(query.type);
    const period = resolvePeriod(query);
    const meta = REPORT_KIND_META.find((k) => k.id === kind)!;

    let data: unknown;
    switch (kind) {
      case 'bilan':
        data = await this.bilan(period);
        break;
      case 'ventes':
        data = await this.ventes(period);
        break;
      case 'encaissements':
        data = await this.encaissements(period);
        break;
      case 'depenses':
        data = await this.depenses(period);
        break;
      case 'benefices':
        data = await this.benefices(period);
        break;
      case 'stocks':
        data = await this.stocks();
        break;
      case 'top_produits':
        data = await this.topProduits(period, query.limit);
        break;
      case 'commandes':
        data = await this.commandes(period);
        break;
      case 'livraisons':
        data = await this.livraisons(period);
        break;
      case 'par_livreur':
        data = await this.parLivreur(period);
        break;
      case 'impayes':
        data = await this.impayes(query.limit);
        break;
      default:
        throw new BadRequestException('Type inconnu');
    }

    return {
      type: kind,
      label: meta.label,
      description: meta.description,
      period: {
        preset: period.preset,
        from: period.fromKey,
        to: period.toKey,
      },
      generatedAt: new Date().toISOString(),
      currency: 'XOF',
      data,
      distinctions: {
        ventes: 'CA = commandes payées ou livrées',
        encaissements: 'Argent reçu (SALE_RECEIPT) — impayé ≠ recette',
        benefice: 'Résultat = encaissements − dépenses',
        remittances:
          'Reversement livreur = entrée caisse C, pas une nouvelle vente',
      },
    };
  }

  /** Totaux plats pour assertions tests / export résumé. */
  extractTotals(report: Awaited<ReturnType<ReportsService['getReport']>>): {
    key: string;
    value: number;
  }[] {
    const d = report.data as Record<string, unknown>;
    const totals: { key: string; value: number }[] = [];
    const push = (key: string, value: unknown) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        totals.push({ key, value: Math.trunc(value) });
      }
    };

    switch (report.type) {
      case 'bilan':
        push('ca', (d.totaux as Record<string, number>)?.ca);
        push(
          'encaissements',
          (d.totaux as Record<string, number>)?.encaissements,
        );
        push('depenses', (d.totaux as Record<string, number>)?.depenses);
        push('remittances', (d.totaux as Record<string, number>)?.remittances);
        push('B', (d.totaux as Record<string, number>)?.B);
        push('C', (d.totaux as Record<string, number>)?.C);
        push('D', (d.totaux as Record<string, number>)?.D);
        push(
          'resultat',
          (d.totaux as Record<string, number>)?.resultat,
        );
        break;
      case 'ventes':
        push('ca', (d.totaux as Record<string, number>)?.ca);
        push('orderCount', (d.totaux as Record<string, number>)?.orderCount);
        break;
      case 'encaissements':
        push('total', (d.totaux as Record<string, number>)?.total);
        break;
      case 'depenses':
        push('total', (d.totaux as Record<string, number>)?.total);
        break;
      case 'benefices':
        push(
          'encaissements',
          (d.totaux as Record<string, number>)?.encaissements,
        );
        push('depenses', (d.totaux as Record<string, number>)?.depenses);
        push('resultat', (d.totaux as Record<string, number>)?.resultat);
        push('margeProduits', (d.totaux as Record<string, number>)?.margeProduits);
        break;
      case 'stocks':
        push('valeurVente', (d.totaux as Record<string, number>)?.valeurVente);
        push('valeurCout', (d.totaux as Record<string, number>)?.valeurCout);
        push('lowStock', (d.totaux as Record<string, number>)?.lowStock);
        push('outOfStock', (d.totaux as Record<string, number>)?.outOfStock);
        break;
      case 'top_produits':
        push('quantitySold', (d.totaux as Record<string, number>)?.quantitySold);
        push('revenue', (d.totaux as Record<string, number>)?.revenue);
        break;
      case 'commandes':
        push('count', (d.totaux as Record<string, number>)?.count);
        push('amount', (d.totaux as Record<string, number>)?.amount);
        break;
      case 'livraisons':
        push('count', (d.totaux as Record<string, number>)?.count);
        push('delivered', (d.totaux as Record<string, number>)?.delivered);
        break;
      case 'par_livreur':
        push('collected', (d.totaux as Record<string, number>)?.collected);
        push('remitted', (d.totaux as Record<string, number>)?.remitted);
        push('sales', (d.totaux as Record<string, number>)?.sales);
        break;
      case 'impayes':
        push('count', (d.totaux as Record<string, number>)?.count);
        push('amount', (d.totaux as Record<string, number>)?.amount);
        break;
      default:
        break;
    }
    return totals;
  }

  // ─── Builders ─────────────────────────────────────────────────────────────

  private async bilan(period: ResolvedPeriod) {
    const dashboard = await this.finance.dashboard({
      dateFrom: period.fromKey,
      dateTo: period.toKey,
    });

    const register = await this.finance.getActiveRegister();
    const days = iterateBusinessDays(period.from, period.to);

    // Agrégats caisse sur la période (B/C/D)
    const txs = await this.prisma.cashTransaction.findMany({
      where: {
        registerId: register.id,
        businessDate: { gte: period.from, lte: period.to },
      },
    });

    let B = 0;
    let C = 0;
    let D = 0;
    let A_first = 0;
    const firstDay = period.from;
    for (const t of txs) {
      if (t.type === CashTxType.IN) B += t.amount;
      if (t.type === CashTxType.REMITTANCE) C += t.amount;
      if (t.type === CashTxType.OUT || t.type === CashTxType.CLOSING_ADJUST) {
        D += t.amount;
      }
      if (
        t.type === CashTxType.OPENING &&
        businessDateKey(t.businessDate) === businessDateKey(firstDay)
      ) {
        A_first += t.amount;
      }
    }

    const daily: Array<{
      date: string;
      A: number;
      B: number;
      C: number;
      D: number;
      E: number;
      locked: boolean;
      ca: number;
    }> = [];

    // Pour jour unique : détail A–E complet ; sinon échantillon / agrégats journaliers via séries dashboard
    if (days.length === 1) {
      const status = await this.finance.getCashStatus(period.fromKey);
      daily.push({
        date: period.fromKey,
        A: status.A_openingBalance,
        B: status.B_directReceipts,
        C: status.C_remittances,
        D: status.D_expenses,
        E: status.E_expectedBalance,
        locked: status.locked,
        ca: status.sales.total,
      });
      A_first = status.A_openingBalance;
      B = status.B_directReceipts;
      C = status.C_remittances;
      D = status.D_expenses;
    } else {
      const caByDay = Object.fromEntries(
        dashboard.series.map((s) => [s.date, s.ca]),
      );
      const remByDay = Object.fromEntries(
        dashboard.series.map((s) => [s.date, s.remittances]),
      );
      const expByDay = Object.fromEntries(
        dashboard.series.map((s) => [s.date, s.depenses]),
      );
      const inByDay: Record<string, number> = {};
      for (const t of txs) {
        if (t.type !== CashTxType.IN) continue;
        const k = businessDateKey(t.businessDate);
        inByDay[k] = (inByDay[k] || 0) + t.amount;
      }
      const closings = await this.prisma.dailyClosing.findMany({
        where: {
          registerId: register.id,
          businessDate: { gte: period.from, lte: period.to },
        },
        select: { businessDate: true, status: true },
      });
      const lockedSet = new Set(
        closings
          .filter((c) => c.status === 'CLOSED')
          .map((c) => businessDateKey(c.businessDate)),
      );

      for (const day of days) {
        const key = businessDateKey(day);
        const b = inByDay[key] || 0;
        const c = remByDay[key] || 0;
        const d = expByDay[key] || 0;
        daily.push({
          date: key,
          A: 0,
          B: b,
          C: c,
          D: d,
          E: b + c - d,
          locked: lockedSet.has(key),
          ca: caByDay[key] || 0,
        });
      }
    }

    const resultat =
      dashboard.encaissements.total - dashboard.depenses.total;

    return {
      totaux: {
        A_ouverturePremierJour: A_first,
        B,
        C,
        D,
        E_theoriquePeriode: A_first + B + C - D,
        ca: dashboard.ca.total,
        encaissements: dashboard.encaissements.total,
        remittances: dashboard.remittances.total,
        depenses: dashboard.depenses.total,
        resultat,
        orderCount: dashboard.ca.orderCount,
      },
      bySource: dashboard.ca.bySource,
      byMethod: dashboard.encaissements.byMethod,
      series: dashboard.series,
      daily,
      note:
        period.preset === 'day'
          ? 'Bilan journalier A–E (même logique que clôture / caisse)'
          : 'Agrégats période — A = ouverture du 1er jour ; B/C/D sommés',
    };
  }

  private async ventes(period: ResolvedPeriod) {
    const paid = await this.prisma.order.findMany({
      where: {
        paymentStatus: PaymentStatus.PAID,
        status: { not: OrderStatus.CANCELLED },
        updatedAt: { gte: period.fromStart, lte: period.toEnd },
      },
      select: {
        id: true,
        number: true,
        total: true,
        source: true,
        status: true,
        paymentStatus: true,
        updatedAt: true,
        customerName: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });

    const delivered = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.DELIVERED,
        paymentStatus: { not: PaymentStatus.PAID },
        delivery: {
          deliveredAt: { gte: period.fromStart, lte: period.toEnd },
        },
      },
      select: {
        id: true,
        number: true,
        total: true,
        source: true,
        status: true,
        paymentStatus: true,
        updatedAt: true,
        customerName: true,
        delivery: { select: { deliveredAt: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });

    const map = new Map<string, (typeof paid)[0] & { day: string }>();
    for (const o of paid) {
      map.set(o.id, { ...o, day: businessDateKey(o.updatedAt) });
    }
    for (const o of delivered) {
      if (map.has(o.id)) continue;
      const day = o.delivery?.deliveredAt
        ? businessDateKey(o.delivery.deliveredAt)
        : businessDateKey(o.updatedAt);
      map.set(o.id, { ...o, day });
    }

    const rows = [...map.values()];
    const bySource: Record<string, number> = {
      PHONE: 0,
      TIKTOK_LIVE: 0,
      IN_STORE: 0,
    };
    let ca = 0;
    for (const r of rows) {
      ca += r.total;
      bySource[r.source] = (bySource[r.source] || 0) + r.total;
    }

    return {
      totaux: { ca, orderCount: rows.length },
      bySource,
      rows: rows.map((r) => ({
        number: r.number,
        day: r.day,
        source: r.source,
        status: r.status,
        paymentStatus: r.paymentStatus,
        customerName: r.customerName,
        total: r.total,
      })),
    };
  }

  private async encaissements(period: ResolvedPeriod) {
    const payments = await this.prisma.payment.findMany({
      where: {
        kind: PaymentKind.SALE_RECEIPT,
        paidAt: { gte: period.fromStart, lte: period.toEnd },
      },
      include: {
        order: { select: { number: true, total: true } },
        recordedBy: { select: { name: true, username: true } },
      },
      orderBy: { paidAt: 'desc' },
      take: 500,
    });

    const byMethod: Record<string, number> = {};
    let total = 0;
    for (const p of payments) {
      total += p.amount;
      byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
    }

    return {
      totaux: { total, count: payments.length },
      byMethod,
      rows: payments.map((p) => ({
        id: p.id,
        day: businessDateKey(p.paidAt),
        method: p.method,
        amount: p.amount,
        orderNumber: p.order?.number ?? null,
        recordedBy: p.recordedBy?.name ?? null,
        reference: p.reference,
      })),
    };
  }

  private async depenses(period: ResolvedPeriod) {
    const expenses = await this.prisma.expense.findMany({
      where: { spentAt: { gte: period.fromStart, lte: period.toEnd } },
      include: {
        category: true,
        createdBy: { select: { name: true, username: true } },
      },
      orderBy: { spentAt: 'desc' },
      take: 500,
    });

    const byCategory: Record<string, number> = {};
    const byMethod: Record<string, number> = {};
    let total = 0;
    for (const e of expenses) {
      total += e.amount;
      const cat = e.category?.name || 'Autres';
      byCategory[cat] = (byCategory[cat] || 0) + e.amount;
      byMethod[e.method] = (byMethod[e.method] || 0) + e.amount;
    }

    return {
      totaux: { total, count: expenses.length },
      byCategory,
      byMethod,
      rows: expenses.map((e) => ({
        id: e.id,
        day: businessDateKey(e.spentAt),
        category: e.category?.name ?? null,
        method: e.method,
        amount: e.amount,
        description: e.description,
        createdBy: e.createdBy?.name ?? null,
      })),
    };
  }

  private async benefices(period: ResolvedPeriod) {
    const [enc, dep, ventes] = await Promise.all([
      this.encaissements(period),
      this.depenses(period),
      this.ventes(period),
    ]);

    // Marge produit sur commandes CA de la période
    const orderIds = (
      await this.prisma.order.findMany({
        where: {
          id: {
            in: (
              await this.caOrderIds(period)
            ),
          },
        },
        select: {
          id: true,
          total: true,
          items: {
            select: {
              quantity: true,
              lineTotal: true,
              product: { select: { costPrice: true } },
            },
          },
        },
      })
    );

    let costTotal = 0;
    let caTotal = 0;
    for (const o of orderIds) {
      caTotal += o.total;
      for (const it of o.items) {
        costTotal += it.quantity * it.product.costPrice;
      }
    }

    const resultat = enc.totaux.total - dep.totaux.total;
    const margeProduits = caTotal - costTotal;

    return {
      totaux: {
        encaissements: enc.totaux.total,
        depenses: dep.totaux.total,
        resultat,
        ca: ventes.totaux.ca,
        coutProduits: costTotal,
        margeProduits,
      },
      byMethodEncaissements: enc.byMethod,
      byCategoryDepenses: dep.byCategory,
      note: 'Résultat cash = encaissements − dépenses ; marge = CA − coût produits',
    };
  }

  private async caOrderIds(period: ResolvedPeriod): Promise<string[]> {
    const paid = await this.prisma.order.findMany({
      where: {
        paymentStatus: PaymentStatus.PAID,
        status: { not: OrderStatus.CANCELLED },
        updatedAt: { gte: period.fromStart, lte: period.toEnd },
      },
      select: { id: true },
    });
    const delivered = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.DELIVERED,
        paymentStatus: { not: PaymentStatus.PAID },
        delivery: {
          deliveredAt: { gte: period.fromStart, lte: period.toEnd },
        },
      },
      select: { id: true },
    });
    return [...new Set([...paid, ...delivered].map((o) => o.id))];
  }

  private async stocks() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    let valeurVente = 0;
    let valeurCout = 0;
    let lowStock = 0;
    let outOfStock = 0;

    const rows = products.map((p) => {
      const available = p.quantityOnHand - p.quantityReserved;
      if (available <= 0) outOfStock += 1;
      else if (available <= p.lowStockThreshold) lowStock += 1;
      valeurVente += p.quantityOnHand * p.salePrice;
      valeurCout += p.quantityOnHand * p.costPrice;
      return {
        sku: p.sku,
        name: p.name,
        category: p.category?.name ?? null,
        brand: p.brand?.name ?? null,
        onHand: p.quantityOnHand,
        reserved: p.quantityReserved,
        available,
        lowStockThreshold: p.lowStockThreshold,
        salePrice: p.salePrice,
        costPrice: p.costPrice,
        isLow: available > 0 && available <= p.lowStockThreshold,
        isOut: available <= 0,
      };
    });

    return {
      totaux: {
        products: products.length,
        valeurVente,
        valeurCout,
        lowStock,
        outOfStock,
      },
      rows,
    };
  }

  private async topProduits(period: ResolvedPeriod, limit = 20) {
    const take = Math.min(Math.max(limit || 20, 1), 100);
    const caIds = await this.caOrderIds(period);
    const items = await this.prisma.orderItem.findMany({
      where: { orderId: { in: caIds.length ? caIds : ['__none__'] } },
      select: {
        productId: true,
        productName: true,
        sku: true,
        quantity: true,
        lineTotal: true,
      },
    });

    const agg = new Map<
      string,
      { productId: string; name: string; sku: string; qty: number; revenue: number }
    >();
    for (const it of items) {
      const cur = agg.get(it.productId) || {
        productId: it.productId,
        name: it.productName,
        sku: it.sku,
        qty: 0,
        revenue: 0,
      };
      cur.qty += it.quantity;
      cur.revenue += it.lineTotal;
      agg.set(it.productId, cur);
    }

    const rows = [...agg.values()]
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, take);

    return {
      totaux: {
        products: rows.length,
        quantitySold: rows.reduce((s, r) => s + r.qty, 0),
        revenue: rows.reduce((s, r) => s + r.revenue, 0),
      },
      rows: rows.map((r, i) => ({
        rank: i + 1,
        sku: r.sku,
        name: r.name,
        quantitySold: r.qty,
        revenue: r.revenue,
      })),
    };
  }

  private async commandes(period: ResolvedPeriod) {
    const orders = await this.prisma.order.findMany({
      where: { createdAt: { gte: period.fromStart, lte: period.toEnd } },
      select: {
        id: true,
        number: true,
        source: true,
        status: true,
        paymentStatus: true,
        total: true,
        createdAt: true,
        customerName: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const byStatus: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    let amount = 0;
    for (const o of orders) {
      byStatus[o.status] = (byStatus[o.status] || 0) + 1;
      bySource[o.source] = (bySource[o.source] || 0) + 1;
      if (o.status !== OrderStatus.CANCELLED) amount += o.total;
    }

    return {
      totaux: { count: orders.length, amount },
      byStatus,
      bySource,
      rows: orders.map((o) => ({
        number: o.number,
        day: businessDateKey(o.createdAt),
        source: o.source,
        status: o.status,
        paymentStatus: o.paymentStatus,
        customerName: o.customerName,
        total: o.total,
      })),
    };
  }

  private async livraisons(period: ResolvedPeriod) {
    const deliveries = await this.prisma.delivery.findMany({
      where: {
        OR: [
          { createdAt: { gte: period.fromStart, lte: period.toEnd } },
          { deliveredAt: { gte: period.fromStart, lte: period.toEnd } },
          { failedAt: { gte: period.fromStart, lte: period.toEnd } },
        ],
      },
      include: {
        order: { select: { number: true, total: true } },
        assignments: {
          where: { status: { not: 'REASSIGNED' } },
          orderBy: { assignedAt: 'desc' },
          take: 1,
          include: {
            courier: { select: { name: true, username: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const byStatus: Record<string, number> = {};
    let delivered = 0;
    let failed = 0;
    for (const d of deliveries) {
      byStatus[d.status] = (byStatus[d.status] || 0) + 1;
      if (d.status === OrderStatus.DELIVERED) delivered += 1;
      if (
        d.status === OrderStatus.DELIVERY_FAILED ||
        d.status === OrderStatus.RETURNED_TO_STORE
      ) {
        failed += 1;
      }
    }

    return {
      totaux: {
        count: deliveries.length,
        delivered,
        failed,
      },
      byStatus,
      rows: deliveries.map((d) => ({
        trackingCode: d.trackingCode,
        orderNumber: d.order?.number ?? null,
        status: d.status,
        city: d.city,
        recipientName: d.recipientName,
        courier: d.assignments[0]?.courier?.name ?? null,
        orderTotal: d.order?.total ?? 0,
        deliveryFee: d.deliveryFee,
        deliveredAt: d.deliveredAt,
      })),
    };
  }

  private async parLivreur(period: ResolvedPeriod) {
    const couriers = await this.prisma.user.findMany({
      where: {
        isActive: true,
        roles: { some: { role: { code: 'DELIVERY' } } },
      },
      select: { id: true, name: true, username: true, phone: true },
      orderBy: { name: 'asc' },
    });

    const rows = [];
    let sales = 0;
    let collected = 0;
    let remitted = 0;

    for (const courier of couriers) {
      const assignments = await this.prisma.deliveryAssignment.findMany({
        where: {
          courierUserId: courier.id,
          assignedAt: { gte: period.fromStart, lte: period.toEnd },
          status: { not: 'REASSIGNED' },
        },
        include: {
          delivery: {
            include: {
              payments: true,
              order: { select: { total: true, deliveryFee: true } },
            },
          },
        },
      });

      const byDelivery = new Map<string, (typeof assignments)[0]>();
      for (const a of assignments) {
        if (!byDelivery.has(a.deliveryId)) byDelivery.set(a.deliveryId, a);
      }
      const unique = [...byDelivery.values()];

      let assigned = unique.length;
      let succeeded = 0;
      let failed = 0;
      let courierSales = 0;
      let courierCollected = 0;
      let deliveryFees = 0;

      for (const a of unique) {
        const d = a.delivery;
        if (d.status === OrderStatus.DELIVERED) {
          succeeded += 1;
          courierSales += d.order.total;
        }
        if (
          d.status === OrderStatus.DELIVERY_FAILED ||
          d.status === OrderStatus.RETURNED_TO_STORE
        ) {
          failed += 1;
        }
        deliveryFees += d.deliveryFee;
        for (const p of d.payments) {
          if (
            p.collectedById === courier.id &&
            p.collectedAt >= period.fromStart &&
            p.collectedAt <= period.toEnd
          ) {
            courierCollected += p.amount;
          }
        }
      }

      const remittedAgg = await this.prisma.deliveryPayment.aggregate({
        where: {
          collectedById: courier.id,
          remittedAt: { gte: period.fromStart, lte: period.toEnd },
        },
        _sum: { amount: true },
      });
      const courierRemitted = remittedAgg._sum.amount ?? 0;

      const held = await this.prisma.deliveryPayment.aggregate({
        where: { collectedById: courier.id, remittedAt: null },
        _sum: { amount: true },
      });

      sales += courierSales;
      collected += courierCollected;
      remitted += courierRemitted;

      rows.push({
        courier: courier.name,
        username: courier.username,
        assigned,
        succeeded,
        failed,
        sales: courierSales,
        collected: courierCollected,
        deliveryFees,
        remitted: courierRemitted,
        remainingToRemit: held._sum.amount ?? 0,
      });
    }

    return {
      totaux: {
        couriers: rows.length,
        sales,
        collected,
        remitted,
      },
      rows,
    };
  }

  private async impayes(limit = 200) {
    const take = Math.min(Math.max(limit || 200, 1), 500);
    const orders = await this.prisma.order.findMany({
      where: {
        paymentStatus: PaymentStatus.UNPAID,
        status: { not: OrderStatus.CANCELLED },
      },
      select: {
        id: true,
        number: true,
        source: true,
        status: true,
        total: true,
        customerName: true,
        customerPhone: true,
        createdAt: true,
        requiresDelivery: true,
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    const amount = orders.reduce((s, o) => s + o.total, 0);

    return {
      totaux: { count: orders.length, amount },
      note: 'Créances ouvertes — hors recettes jusqu’à encaissement SALE_RECEIPT',
      rows: orders.map((o) => ({
        number: o.number,
        day: businessDateKey(o.createdAt),
        source: o.source,
        status: o.status,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        total: o.total,
        requiresDelivery: o.requiresDelivery,
      })),
    };
  }
}
