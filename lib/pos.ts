export type PosProduct = {
  id: string;
  name: string;
  barcode: string | null;
  imageUrl: string | null;
  salePriceCents: number;
  stockQuantity: string;
  minStockQuantity: string;
  trackStock: boolean;
  quickSale: boolean;
  unit: string;
  categoryName: string | null;
};
