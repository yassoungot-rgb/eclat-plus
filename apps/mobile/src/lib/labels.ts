export const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nouvelle',
  PENDING_CONFIRMATION: 'En attente',
  CONFIRMED: 'Confirmée',
  PREPARING: 'Préparation',
  READY_FOR_DELIVERY: 'Prête',
  ASSIGNED: 'À prendre',
  OUT_FOR_DELIVERY: 'En route',
  DELIVERED: 'Livrée',
  DELIVERY_FAILED: 'Échec',
  RETURNED_TO_STORE: 'Retour boutique',
  CANCELLED: 'Annulée',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  UNPAID: 'Impayée',
  PAID: 'Payée',
  PARTIAL: 'Partiel',
  REFUNDED: 'Remboursée',
};
