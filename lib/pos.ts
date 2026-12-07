export type ProductUnit = 'unit' | 'kg' | 'gram' | 'liter';

export type PosProduct = {
  id: string;
  baseProductId?: string;
  presentationId?: string | null;
  unitsPerPack?: number;
  name: string;
  barcode: string | null;
  imageUrl: string | null;
  unit: ProductUnit;
  salePriceCents: number;
  stockQuantity: string;
  minStockQuantity: string;
  trackStock: boolean;
  quickSale: boolean;
  categoryName: string | null;
};

export function isFractionalUnit(unit: ProductUnit): boolean {
  return unit === 'kg' || unit === 'gram' || unit === 'liter';
}

export const UNIT_SHORT_LABELS: Record<ProductUnit, string> = {
  unit: 'u.',
  kg: 'kg',
  gram: 'g',
  liter: 'L',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  mercadopago: 'Mercado Pago',
  other: 'Otro',
};
