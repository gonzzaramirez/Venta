export type PurchaseItemInput = {
  productId: string;
  quantity: number;
  unitCostCents: number;
  batchCode?: string | null;
  expiresAt?: string | null;
};

export type NormalizedPurchaseItem = {
  productId: string;
  quantity: number;
  unitCostCents: number;
  subtotalCents: number;
  batchCode: string | null;
  expiresAt: Date | null;
};

export function normalizePurchaseItems(items: PurchaseItemInput[]): NormalizedPurchaseItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Agregá al menos un producto a la compra');
  }

  const normalized: NormalizedPurchaseItem[] = [];
  for (const item of items) {
    const productId = String(item?.productId ?? '').trim();
    if (!productId) throw new Error('Producto inválido en la compra');

    const qty = Math.round(Number(item.quantity) * 1000) / 1000;
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error('La cantidad de cada ítem debe ser mayor a cero');
    }

    const unitCostCents = Math.round(Number(item.unitCostCents));
    if (!Number.isFinite(unitCostCents) || unitCostCents < 0) {
      throw new Error('Costo unitario inválido');
    }

    const batchCode = item.batchCode ? String(item.batchCode).trim().slice(0, 64) || null : null;
    let expiresAt: Date | null = null;
    if (item.expiresAt && String(item.expiresAt).trim()) {
      const parsed = new Date(`${String(item.expiresAt).trim()}T23:59:59Z`);
      if (Number.isNaN(parsed.getTime())) throw new Error('Fecha de vencimiento inválida');
      expiresAt = parsed;
    }

    normalized.push({
      productId,
      quantity: qty,
      unitCostCents,
      subtotalCents: Math.round(unitCostCents * qty),
      batchCode,
      expiresAt,
    });
  }

  return normalized.sort((a, b) => a.productId.localeCompare(b.productId));
}

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  alquiler: 'Alquiler',
  servicios: 'Servicios (luz, agua, internet)',
  proveedores: 'Proveedores',
  impuestos: 'Impuestos y tasas',
  sueldos: 'Sueldos / adelantos',
  mantenimiento: 'Mantenimiento',
  otros: 'Otros gastos',
};
