import type { Sale } from './api';

/** Articles amount of a sale (subtotal − reduction), never including the delivery fee. */
export function saleAmountFor(
  sale?: Pick<Sale, 'subtotal' | 'reduction'> | null,
): number | null {
  if (!sale) return null;
  return Math.max(
    0,
    (Number(sale.subtotal) || 0) - (Number(sale.reduction) || 0),
  );
}

export type SaleReceiptTotals = {
  saleAmount: number;
  deliveryFee: number;
  hasDelivery: boolean;
  total: number;
};

/**
 * Mirrors gest `SaleReceipt`: sales.total excludes the fee once a delivery is
 * validated, so the receipt rebuilds the total from subtotal − reduction + fee.
 */
export function saleReceiptTotals(
  sale: Pick<Sale, 'subtotal' | 'reduction' | 'deliveryFee' | 'withDelivery'>,
): SaleReceiptTotals {
  const saleAmount = saleAmountFor(sale) ?? 0;
  const deliveryFee = Math.max(0, Number(sale.deliveryFee) || 0);
  const hasDelivery = Boolean(sale.withDelivery) || deliveryFee > 0;
  return { saleAmount, deliveryFee, hasDelivery, total: saleAmount + deliveryFee };
}
