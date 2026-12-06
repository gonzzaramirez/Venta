export const PAYMENT_METHODS = [
  'cash',
  'debit',
  'credit',
  'transfer',
  'mercadopago',
  'other',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type CartProductItem = {
  productId: string;
  presentationId?: string | null;
  quantity: number;
};

export type CartFreeItem = {
  productId?: null;
  name: string;
  unitPriceCents: number;
  quantity: number;
};

export type CartItem = CartProductItem | CartFreeItem;

export type SalePaymentInput = {
  method: PaymentMethod;
  amountCents: number;
  reference?: string | null;
};

export type NormalizedCart = {
  catalogItems: CartProductItem[];
  freeItems: Array<{ name: string; unitPriceCents: number; quantity: number }>;
};

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export function isFreeCartItem(item: CartItem): item is CartFreeItem {
  return !('productId' in item) || item.productId === null || item.productId === undefined;
}

export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Validates and normalizes cart items:
 * - Consolidates repeated catalog productIds and sorts them deterministically for lock ordering.
 * - Validates free-form items (name, positive quantity, non-negative integer cents).
 */
export function normalizeCartItems(items: CartItem[]): NormalizedCart {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('El carrito está vacío');
  }

  const catalogTotals = new Map<
    string,
    { productId: string; presentationId: string | null; quantity: number }
  >();
  const freeItems: NormalizedCart['freeItems'] = [];

  for (const item of items) {
    if (!item || !Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new Error('Cantidad inválida');
    }
    const qty = roundQuantity(item.quantity);
    if (qty <= 0) throw new Error('Cantidad inválida');

    if (isFreeCartItem(item)) {
      const name = String(item.name ?? '').trim();
      if (!name) throw new Error('El artículo libre necesita una descripción');
      if (name.length > 120) throw new Error('La descripción del artículo libre es demasiado larga');
      if (!Number.isFinite(item.unitPriceCents) || item.unitPriceCents < 0) {
        throw new Error('Precio inválido en artículo libre');
      }
      freeItems.push({
        name,
        unitPriceCents: Math.round(item.unitPriceCents),
        quantity: qty,
      });
    } else {
      const productId = String(item.productId ?? '').trim();
      if (!productId) throw new Error('Producto inválido');
      const presentationId = item.presentationId ? String(item.presentationId).trim() || null : null;
      const key = `${productId}::${presentationId ?? ''}`;
      const existing = catalogTotals.get(key);
      catalogTotals.set(key, {
        productId,
        presentationId,
        quantity: roundQuantity((existing?.quantity ?? 0) + qty),
      });
    }
  }

  const catalogItems = Array.from(catalogTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) =>
      value.presentationId
        ? { productId: value.productId, presentationId: value.presentationId, quantity: value.quantity }
        : { productId: value.productId, quantity: value.quantity },
    );

  return { catalogItems, freeItems };
}

/**
 * Normalizes and validates single or mixed payments against the sale total.
 */
export function normalizeSalePayments(
  totalCents: number,
  payments?: SalePaymentInput[],
  fallbackMethod: PaymentMethod = 'cash',
): SalePaymentInput[] {
  const safeTotal = Math.max(0, Math.round(totalCents));

  if (!payments || payments.length === 0) {
    if (!isPaymentMethod(fallbackMethod)) throw new Error('Método de pago inválido');
    return [{ method: fallbackMethod, amountCents: safeTotal, reference: null }];
  }

  const normalized: SalePaymentInput[] = [];
  for (const payment of payments) {
    if (!payment || !isPaymentMethod(payment.method)) {
      throw new Error('Método de pago inválido');
    }
    if (!Number.isFinite(payment.amountCents) || payment.amountCents < 0) {
      throw new Error('Monto de pago inválido');
    }
    const amountCents = Math.round(payment.amountCents);
    if (amountCents === 0 && safeTotal > 0) continue;
    normalized.push({
      method: payment.method,
      amountCents,
      reference: payment.reference ? String(payment.reference).trim().slice(0, 120) : null,
    });
  }

  if (normalized.length === 0) {
    if (safeTotal === 0) {
      return [{ method: fallbackMethod, amountCents: 0, reference: null }];
    }
    throw new Error('Ingresá al menos un medio de pago con monto mayor a cero');
  }

  const sum = normalized.reduce((acc, p) => acc + p.amountCents, 0);
  if (sum !== safeTotal) {
    throw new Error('La suma de los pagos debe coincidir exactamente con el total de la venta');
  }

  return normalized;
}

export function computeChangeCents(cashDueCents: number, cashReceivedCents: number) {
  const due = Math.max(0, Math.round(cashDueCents));
  const received = Math.max(0, Math.round(cashReceivedCents));
  return {
    changeCents: Math.max(0, received - due),
    missingCents: Math.max(0, due - received),
  };
}
