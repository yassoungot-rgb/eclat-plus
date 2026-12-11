/** Mirrors gest `lib/livreur-situation.ts` for offline fallback. */
/**
 * Situation journalière livreur — buckets mutuellement exclusifs par statut.
 *
 * - confirmées : livrée (Livré et payé)
 * - annulées : annulée
 * - nonLivrées : non_livrée + en_transit (Reporté) + en_préparation + expédiée
 *
 * Jour = Abidjan/UTC (offset 0) via préfixe ISO YYYY-MM-DD.
 * Inclut une course si created_at, updated_at ou delivered_at tombe sur ce jour.
 *
 * Montants de vente = articles hors frais de livraison (règle : une vente livrée
 * ne compte jamais les frais). Les frais sont suivis à part :
 * encaisséClient = ventesCumul + fraisDeduits ; netAprèsFrais = ventesCumul.
 */

export type LivreurSituationBucket = {
  count: number
  /** Cumul des montants de vente hors frais de livraison. */
  salesTotal: number
}

export type LivreurSituationDuJour = {
  date: string
  confirmées: LivreurSituationBucket
  annulées: LivreurSituationBucket
  nonLivrées: LivreurSituationBucket
  /** Cumul des frais de livraison (delivery_fee) sur toutes les courses du jour. */
  fraisLivraison: { count: number; total: number }
  /** Cumul ventes confirmées, hors frais de livraison. */
  ventesCumul: number
  /** Frais de livraison des courses confirmées (suivis à part, jamais dans la vente). */
  fraisDeduits: number
  /** Montant collecté auprès des clients sur les confirmées : ventesCumul + fraisDeduits. */
  encaisséClient: number
  /** Net à reverser = encaisséClient − fraisDeduits = ventesCumul (pas de double déduction). */
  netAprèsFrais: number
}

export type LivreurSituationDeliveryInput = {
  status: string
  /** Montant livraison (articles + frais) collecté auprès du client. */
  total: number
  deliveryFee: number
  createdAt: string
  updatedAt?: string
  deliveredAt?: string | null
  /** Montant articles de la vente liée (sous-total − réduction) ; sinon delivery.total − frais. */
  saleAmount?: number | null
}

export function dayKey(iso: string | null | undefined): string | null {
  if (!iso) return null
  const key = String(iso).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null
}

export function todayKey(now: Date = new Date()): string {
  // Africa/Abidjan = UTC+0 — ISO date from UTC matches local calendar day.
  return now.toISOString().slice(0, 10)
}

/** Jour de validation livreur : deliveredAt, sinon updatedAt, sinon createdAt. */
export function validationDayKey(d: {
  deliveredAt?: string | null
  updatedAt?: string | null
  createdAt?: string | null
}): string | null {
  return dayKey(d.deliveredAt) || dayKey(d.updatedAt) || dayKey(d.createdAt)
}

export function shiftDayKey(day: string, deltaDays: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d!))
  dt.setUTCDate(dt.getUTCDate() + deltaDays)
  return dt.toISOString().slice(0, 10)
}

export function isDeliveryOnDay(
  d: Pick<LivreurSituationDeliveryInput, 'createdAt' | 'updatedAt' | 'deliveredAt'>,
  day: string,
): boolean {
  return (
    dayKey(d.createdAt) === day ||
    dayKey(d.updatedAt) === day ||
    dayKey(d.deliveredAt) === day
  )
}

/** Sale amount without delivery fee, from the linked sale or the delivery itself. */
export function saleAmountExclFee(
  d: Pick<LivreurSituationDeliveryInput, 'total' | 'deliveryFee' | 'saleAmount'>,
): number {
  if (d.saleAmount != null && Number.isFinite(Number(d.saleAmount))) {
    return Math.max(0, Math.round(Number(d.saleAmount)))
  }
  const fee = Math.max(0, Math.round(Number(d.deliveryFee) || 0))
  return Math.max(0, Math.round(Number(d.total) || 0) - fee)
}

function emptyBucket(): LivreurSituationBucket {
  return { count: 0, salesTotal: 0 }
}

export function computeLivreurSituationDuJour(
  deliveries: LivreurSituationDeliveryInput[],
  day: string = todayKey(),
): LivreurSituationDuJour {
  const confirmées = emptyBucket()
  const annulées = emptyBucket()
  const nonLivrées = emptyBucket()
  let fraisCount = 0
  let fraisTotal = 0
  let fraisDeduits = 0

  for (const d of deliveries) {
    if (!isDeliveryOnDay(d, day)) continue
    const amount = saleAmountExclFee(d)
    const fee = Math.max(0, Math.round(Number(d.deliveryFee) || 0))
    fraisCount += 1
    fraisTotal += fee

    if (d.status === 'livrée') {
      confirmées.count += 1
      confirmées.salesTotal += amount
      fraisDeduits += fee
    } else if (d.status === 'annulée') {
      annulées.count += 1
      annulées.salesTotal += amount
    } else {
      // non_livrée, en_transit (Reporté), en_préparation, expédiée, …
      nonLivrées.count += 1
      nonLivrées.salesTotal += amount
    }
  }

  const ventesCumul = confirmées.salesTotal

  return {
    date: day,
    confirmées,
    annulées,
    nonLivrées,
    fraisLivraison: { count: fraisCount, total: fraisTotal },
    ventesCumul,
    fraisDeduits,
    encaisséClient: ventesCumul + fraisDeduits,
    netAprèsFrais: ventesCumul,
  }
}
