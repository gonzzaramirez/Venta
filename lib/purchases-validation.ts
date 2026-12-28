import { fitsIntegerCents } from './money-validation';

export type PurchaseItemInput = {
  productId: string;
  quantity: number;
  unitCostCents: number;
  batchCode?: string | null;
  expiresAt?: string | null;
  /** Cantidad recibida ahora; por defecto igual a `quantity` (recepción completa). */
  receivedQuantity?: number;
};

export type NormalizedPurchaseItem = {
  productId: string;
  quantity: number;
  receivedQuantity: number;
  unitCostCents: number;
  subtotalCents: number;
  receivedSubtotalCents: number;
  batchCode: string | null;
  expiresAt: Date | null;
};

export function normalizePurchaseItems(items: PurchaseItemInput[]): NormalizedPurchaseItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Agregá al menos un producto a la compra');
  }
  if (items.length > 1000) {
    throw new Error('El límite por compra es de 1.000 ítems.');
  }

  const normalized: NormalizedPurchaseItem[] = [];
  for (const item of items) {
    const productId = String(item?.productId ?? '').trim();
    if (!productId) throw new Error('Producto inválido en la compra');

    const qty = Math.round(Number(item.quantity) * 1000) / 1000;
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error('La cantidad de cada ítem debe ser mayor a cero');
    }
    if (qty > 1_000_000) {
      throw new Error('La cantidad de un ítem no puede superar 1.000.000.');
    }

    const unitCostCents = Math.round(Number(item.unitCostCents));
    if (!Number.isFinite(unitCostCents) || unitCostCents < 0 || !fitsIntegerCents(unitCostCents)) {
      throw new Error('Costo unitario inválido');
    }

    const rawReceived =
      item.receivedQuantity === undefined || item.receivedQuantity === null
        ? qty
        : Number(item.receivedQuantity);
    let receivedQuantity = Math.round(rawReceived * 1000) / 1000;
    if (!Number.isFinite(receivedQuantity) || receivedQuantity < 0) {
      throw new Error('La cantidad recibida no puede ser negativa');
    }
    if (receivedQuantity - qty > 0.0005) {
      throw new Error('La cantidad recibida no puede superar la cantidad de la compra');
    }
    receivedQuantity = Math.min(receivedQuantity, qty);

    const subtotalCents = Math.round(unitCostCents * qty);
    const receivedSubtotalCents = Math.round(unitCostCents * receivedQuantity);
    if (!fitsIntegerCents(subtotalCents) || !fitsIntegerCents(receivedSubtotalCents)) {
      throw new Error('El subtotal de un ítem supera el máximo permitido. Revisá los importes.');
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
      receivedQuantity,
      unitCostCents,
      subtotalCents,
      receivedSubtotalCents,
      batchCode,
      expiresAt,
    });
  }

  // Orden determinista y estable: los productos repetidos conservan su orden de carga.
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
