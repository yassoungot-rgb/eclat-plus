export const STATUS_LABELS: Record<string, string> = {
  // GEST deliveries
  en_préparation: 'En préparation',
  expédiée: 'Expédiée',
  en_transit: 'En transit',
  livrée: 'Livré et payé',
  non_livrée: 'Non livré',
  annulée: 'Annulé',
  // GEST sales
  en_attente: 'En attente',
  payée: 'Payée',
};

export const SALE_STATUS_LABELS: Record<string, string> = {
  en_attente: 'En attente',
  payée: 'Payée',
  annulée: 'Annulée',
};

/**
 * Options livreur (liste déroulante).
 * - livrée → Livré et payé (verrouille)
 * - annulée → Annulé (verrouille)
 * - en_transit → Reporté (reste modifiable côté API)
 */
export const LIVREUR_STATUS_OPTIONS = [
  { value: 'livrée', label: 'Livré et payé', locks: true },
  { value: 'annulée', label: 'Annulé', locks: true },
  { value: 'en_transit', label: 'Reporté', locks: false },
] as const;

export type LivreurStatusValue =
  (typeof LIVREUR_STATUS_OPTIONS)[number]['value'];

export function isLivreurTerminalStatus(status: string): boolean {
  return status === 'livrée' || status === 'annulée';
}

export function isLivreurLockedStatus(status: string): boolean {
  // API + produit : livré/payé et annulé verrouillent.
  // non_livrée historique reste verrouillé côté API.
  return (
    status === 'livrée' || status === 'annulée' || status === 'non_livrée'
  );
}

/** Courses encore actionnables par le livreur. */
export const COURIER_ACTIVE_STATUSES = [
  'en_préparation',
  'expédiée',
  'en_transit',
] as const;

export const COURIER_DONE_STATUSES = [
  'livrée',
  'non_livrée',
  'annulée',
] as const;

export function livreurOptionLabel(value: string): string {
  const opt = LIVREUR_STATUS_OPTIONS.find((o) => o.value === value);
  return opt?.label || STATUS_LABELS[value] || value;
}
