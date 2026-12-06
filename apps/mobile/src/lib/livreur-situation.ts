/** Mirrors gest `lib/livreur-situation.ts` for offline fallback. */

export type LivreurSituationBucket = {
  count: number;
  salesTotal: number;
};

export type LivreurSituationDuJour = {
  date: string;
  confirmées: LivreurSituationBucket;
  annulées: LivreurSituationBucket;
  nonLivrées: LivreurSituationBucket;
  fraisLivraison: { count: number; total: number };
  /** Cumul ventes confirmées (brut, avant déduction frais). */
  ventesCumul: number;
  /** Frais déduits des confirmées uniquement. */
  fraisDeduits: number;
  /** ventesCumul − fraisDeduits (jamais négatif). */
  netAprèsFrais: number;
};

export type LivreurSituationDeliveryInput = {
  status: string;
  total: number;
  deliveryFee: number;
  createdAt: string;
  updatedAt?: string;
  deliveredAt?: string | null;
  saleTotal?: number | null;
};

export function dayKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const key = String(iso).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function todayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Jour de validation livreur : deliveredAt, sinon updatedAt, sinon createdAt. */
export function validationDayKey(d: {
  deliveredAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}): string | null {
  return dayKey(d.deliveredAt) || dayKey(d.updatedAt) || dayKey(d.createdAt);
}

export function shiftDayKey(day: string, deltaDays: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function isDeliveryOnDay(
  d: Pick<
    LivreurSituationDeliveryInput,
    'createdAt' | 'updatedAt' | 'deliveredAt'
  >,
  day: string,
): boolean {
  return (
    dayKey(d.createdAt) === day ||
    dayKey(d.updatedAt) === day ||
    dayKey(d.deliveredAt) === day
  );
}

function emptyBucket(): LivreurSituationBucket {
  return { count: 0, salesTotal: 0 };
}

export function computeLivreurSituationDuJour(
  deliveries: LivreurSituationDeliveryInput[],
  day: string = todayKey(),
): LivreurSituationDuJour {
  const confirmées = emptyBucket();
  const annulées = emptyBucket();
  const nonLivrées = emptyBucket();
  let fraisCount = 0;
  let fraisTotal = 0;
  let fraisDeduits = 0;

  for (const d of deliveries) {
    if (!isDeliveryOnDay(d, day)) continue;
    const saleTotal =
      d.saleTotal != null && Number.isFinite(Number(d.saleTotal))
        ? Math.max(0, Math.round(Number(d.saleTotal)))
        : Math.max(0, Math.round(Number(d.total) || 0));
    const fee = Math.max(0, Math.round(Number(d.deliveryFee) || 0));
    fraisCount += 1;
    fraisTotal += fee;

    if (d.status === 'livrée') {
      confirmées.count += 1;
      confirmées.salesTotal += saleTotal;
      fraisDeduits += fee;
    } else if (d.status === 'annulée') {
      annulées.count += 1;
      annulées.salesTotal += saleTotal;
    } else {
      nonLivrées.count += 1;
      nonLivrées.salesTotal += saleTotal;
    }
  }

  const ventesCumul = confirmées.salesTotal;
  const netAprèsFrais = Math.max(0, ventesCumul - fraisDeduits);

  return {
    date: day,
    confirmées,
    annulées,
    nonLivrées,
    fraisLivraison: { count: fraisCount, total: fraisTotal },
    ventesCumul,
    fraisDeduits,
    netAprèsFrais,
  };
}
