import {
  isLowStock,
  isOutOfStock,
  quantityAvailable,
} from '@eclat-plus/shared';

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  unit: string;
  salePrice: number;
  costPrice: number;
  quantityOnHand: number;
  quantityReserved: number;
  lowStockThreshold: number;
  isActive: boolean;
  categoryId: string | null;
  brandId: string | null;
  preferredSupplierId: string | null;
  createdAt: Date;
  updatedAt: Date;
  category?: { id: string; name: string; slug: string } | null;
  brand?: { id: string; name: string } | null;
};

export function presentProduct(product: ProductRow) {
  const available = quantityAvailable(
    product.quantityOnHand,
    product.quantityReserved,
  );
  return {
    ...product,
    quantityAvailable: available,
    isLowStock: isLowStock(product),
    isOutOfStock: isOutOfStock(product),
  };
}
