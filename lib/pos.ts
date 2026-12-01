export type PosProduct = {
  id: string;
  name: string;
  barcode: string | null;
  salePriceCents: number;
  stockQuantity: string;
  trackStock: boolean;
  quickSale: boolean;
  categoryName: string | null;
};
