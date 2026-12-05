export const STATUS_LABELS: Record<string, string> = {
  // GEST deliveries
  en_préparation: 'En préparation',
  expédiée: 'Expédiée',
  en_transit: 'En transit',
  livrée: 'Livrée et payée',
  non_livrée: 'Non livrée',
  annulée: 'Annulée',
  // GEST sales
  en_attente: 'En attente',
  payée: 'Payée',
};

export const SALE_STATUS_LABELS: Record<string, string> = {
  en_attente: 'En attente',
  payée: 'Payée',
  annulée: 'Annulée',
};

/** Statuts livreur (progression mission). */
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
