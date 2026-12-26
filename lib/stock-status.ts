export type StockLevel = 'out' | 'low' | 'warn' | 'ok' | 'untracked';

export type StockStatus = {
  level: StockLevel;
  /** Texto corto para badges/tiles del POS (ej. "Sin stock", "Quedan 3"). */
  badgeText: string;
  /** Texto explicativo con el mínimo configurado (para tooltips, alertas y carrito). */
  detailText: string;
  isCritical: boolean;
  isWarning: boolean;
};

const qtyFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });

export function formatStockQty(value: number) {
  return qtyFormat.format(Math.round(value * 1000) / 1000);
}

/**
 * Semáforo de stock por producto:
 * - Rojo: sin stock (<= 0) o en/bajo el mínimo configurado del producto (`stock <= minStock`).
 * - Amarillo: por encima del mínimo pero a menos de 2 veces el mínimo (`min < stock <= 2 * min`).
 * - Normal: por encima de esa zona de aviso.
 */
export function getStockStatus(input: {
  trackStock: boolean;
  stockQuantity: string | number;
  minStockQuantity: string | number;
}): StockStatus {
  if (!input.trackStock) {
    return {
      level: 'untracked',
      badgeText: 'Sin control de stock',
      detailText: 'Producto sin descuento automático de stock.',
      isCritical: false,
      isWarning: false,
    };
  }

  const stock = Number(input.stockQuantity);
  const min = Number(input.minStockQuantity);
  const safeStock = Number.isFinite(stock) ? stock : 0;
  const safeMin = Number.isFinite(min) && min > 0 ? min : 0;

  if (safeStock <= 0) {
    return {
      level: 'out',
      badgeText: 'Sin stock',
      detailText: 'No queda stock disponible.',
      isCritical: true,
      isWarning: false,
    };
  }

  if (safeMin > 0 && safeStock <= safeMin) {
    return {
      level: 'low',
      badgeText: `Quedan ${formatStockQty(safeStock)}`,
      detailText: `Bajo el mínimo pedido (mínimo: ${formatStockQty(safeMin)}, quedan ${formatStockQty(safeStock)}).`,
      isCritical: true,
      isWarning: false,
    };
  }

  if (safeMin > 0 && safeStock <= safeMin * 2) {
    return {
      level: 'warn',
      badgeText: `Quedan ${formatStockQty(safeStock)}`,
      detailText: `Stock acercándose al mínimo (mínimo: ${formatStockQty(safeMin)}, quedan ${formatStockQty(safeStock)}).`,
      isCritical: false,
      isWarning: true,
    };
  }

  return {
    level: 'ok',
    badgeText: `${formatStockQty(safeStock)} en stock`,
    detailText: `${formatStockQty(safeStock)} disponibles.`,
    isCritical: false,
    isWarning: false,
  };
}
