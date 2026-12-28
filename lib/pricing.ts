export type RoundingMode = 'none' | 'unit' | 'ends_90' | 'ends_99' | 'nearest_50' | 'nearest_100';
export type PricingScopeType = 'all' | 'category' | 'supplier';

export const ROUNDING_MODE_LABELS: Record<RoundingMode, string> = {
  none: 'Sin redondeo',
  unit: 'Al peso ($1)',
  ends_90: 'Terminado en 90',
  ends_99: 'Terminado en 99',
  nearest_50: 'Múltiplo de $50',
  nearest_100: 'Múltiplo de $100',
};

/**
 * Applies commercial rounding rules over cent values (ARS).
 */
export function applyRounding(cents: number, mode: RoundingMode): number {
  const safe = Math.max(0, Math.round(cents));
  if (safe === 0 || mode === 'none') return safe;

  const pesos = safe / 100;

  switch (mode) {
    case 'unit':
      return Math.round(pesos) * 100;
    case 'nearest_50':
      return Math.max(50, Math.round(pesos / 50) * 50) * 100;
    case 'nearest_100':
      return Math.max(100, Math.round(pesos / 100) * 100) * 100;
    case 'ends_90': {
      // Nearest peso ending in 90 (e.g., 1234 -> 1190 or 1290; chooses closest >= 90).
      const base = Math.floor(pesos / 100) * 100;
      const candidates = [base - 10, base + 90, base + 190].filter((v) => v >= 90);
      let best = candidates[0] ?? 90;
      for (const candidate of candidates) {
        if (Math.abs(candidate - pesos) < Math.abs(best - pesos)) best = candidate;
      }
      return best * 100;
    }
    case 'ends_99': {
      const base = Math.floor(pesos / 100) * 100;
      const candidates = [base - 1, base + 99, base + 199].filter((v) => v >= 99);
      let best = candidates[0] ?? 99;
      for (const candidate of candidates) {
        if (Math.abs(candidate - pesos) < Math.abs(best - pesos)) best = candidate;
      }
      return best * 100;
    }
    default:
      return safe;
  }
}

/**
 * Returns markup percentage over purchase cost: ((sale - purchase) / purchase) * 100.
 * Returns null if purchase cost is 0.
 */
export function computeMarginPercent(purchaseCents: number, saleCents: number): number | null {
  if (purchaseCents <= 0) return null;
  const pct = ((saleCents - purchaseCents) / purchaseCents) * 100;
  return Math.round(pct * 10) / 10;
}

/**
 * Computes sale price from purchase cost and desired markup percentage, applying rounding.
 */
export function computeSaleFromMargin(
  purchaseCents: number,
  markupPercent: number,
  roundingMode: RoundingMode = 'unit',
): number {
  const safePurchase = Math.max(0, Math.round(purchaseCents));
  const raw = Math.round(safePurchase * (1 + markupPercent / 100));
  return applyRounding(raw, roundingMode);
}

export type PricedProductInput = {
  id: string;
  name: string;
  categoryId: string | null;
  purchasePriceCents: number;
  salePriceCents: number;
};

export type BulkPriceConfig = {
  /** 'cost' = supplier/cost changed; 'sale' = direct sale price adjustment */
  target: 'cost' | 'sale';
  /** Positive for increase (+10), negative for decrease (-5) */
  percent: number;
  /** When target === 'cost', whether to scale sale price proportionally or absorb cost change */
  keepMargin: boolean;
  roundingMode: RoundingMode;
};

export type BulkPricePreviewRow = {
  id: string;
  name: string;
  oldPurchaseCents: number;
  newPurchaseCents: number;
  oldSaleCents: number;
  newSaleCents: number;
  oldMarginPercent: number | null;
  newMarginPercent: number | null;
  changed: boolean;
};

export function previewBulkPriceChange(
  products: PricedProductInput[],
  config: BulkPriceConfig,
): {
  rows: BulkPricePreviewRow[];
  changedCount: number;
  upCount: number;
  downCount: number;
} {
  const factor = 1 + config.percent / 100;
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error('Porcentaje inválido');
  }

  let changedCount = 0;
  let upCount = 0;
  let downCount = 0;

  const rows: BulkPricePreviewRow[] = products.map((product) => {
    let newPurchaseCents = product.purchasePriceCents;
    let newSaleCents = product.salePriceCents;

    if (config.target === 'cost') {
      newPurchaseCents = Math.max(0, Math.round(product.purchasePriceCents * factor));
      if (config.keepMargin) {
        newSaleCents = applyRounding(Math.round(product.salePriceCents * factor), config.roundingMode);
      }
    } else {
      newSaleCents = applyRounding(Math.round(product.salePriceCents * factor), config.roundingMode);
    }

    const changed =
      newPurchaseCents !== product.purchasePriceCents || newSaleCents !== product.salePriceCents;
    if (changed) {
      changedCount++;
      if (newSaleCents > product.salePriceCents || newPurchaseCents > product.purchasePriceCents) {
        upCount++;
      } else {
        downCount++;
      }
    }

    return {
      id: product.id,
      name: product.name,
      oldPurchaseCents: product.purchasePriceCents,
      newPurchaseCents,
      oldSaleCents: product.salePriceCents,
      newSaleCents,
      oldMarginPercent: computeMarginPercent(product.purchasePriceCents, product.salePriceCents),
      newMarginPercent: computeMarginPercent(newPurchaseCents, newSaleCents),
      changed,
    };
  });

  return { rows, changedCount, upCount, downCount };
}

export type PricedPackInput = {
  id: string;
  productId: string;
  unitsPerPack: number;
  salePriceCents: number;
};

export type PackPriceChange = {
  presentationId: string;
  productId: string;
  oldSaleCents: number;
  newSaleCents: number;
};

/**
 * Escala el precio de packs activos cuando cambia el precio de venta de sus productos.
 * Si el ajuste es sólo de costo absorbido (keepMargin=false), los precios no se tocan.
 */
export function previewPackBulkPriceChange(
  packs: PricedPackInput[],
  config: Pick<BulkPriceConfig, 'target' | 'percent' | 'keepMargin' | 'roundingMode'>,
): PackPriceChange[] {
  const factor = 1 + config.percent / 100;
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error('Porcentaje inválido');
  }
  if (config.target !== 'sale' && !config.keepMargin) return [];

  const changes: PackPriceChange[] = [];
  for (const pack of packs) {
    const next = applyRounding(Math.round(pack.salePriceCents * factor), config.roundingMode);
    if (next !== pack.salePriceCents) {
      changes.push({
        presentationId: pack.id,
        productId: pack.productId,
        oldSaleCents: pack.salePriceCents,
        newSaleCents: next,
      });
    }
  }
  return changes;
}

/**
 * Precio de venta de un pack según regla de ganancia sobre el costo de sus unidades base.
 */
export function computePackSaleFromMargin(
  basePurchasePriceCents: number,
  unitsPerPack: number,
  markupPercent: number,
  roundingMode: RoundingMode = 'unit',
): number {
  const baseCost = Math.max(0, Math.round(basePurchasePriceCents * unitsPerPack));
  return computeSaleFromMargin(baseCost, markupPercent, roundingMode);
}

export type PricingRuleItem = {
  id: string;
  scopeType: PricingScopeType;
  scopeId: string | null;
  markupPercent: number;
  roundingMode: RoundingMode;
  priority: number;
};

/**
 * Resolves which pricing rule wins for a product.
 * Specificity order: supplier (3) > category (2) > all (1), tie-broken by explicit priority.
 */
export function resolvePricingRule(
  product: { categoryId: string | null },
  supplierIds: readonly string[],
  rules: readonly PricingRuleItem[],
): PricingRuleItem | null {
  const supplierSet = new Set(supplierIds);
  const matching = rules.filter((rule) => {
    if (rule.scopeType === 'all') return true;
    if (rule.scopeType === 'category') return rule.scopeId !== null && rule.scopeId === product.categoryId;
    if (rule.scopeType === 'supplier') return rule.scopeId !== null && supplierSet.has(rule.scopeId);
    return false;
  });

  if (matching.length === 0) return null;

  const weight: Record<PricingScopeType, number> = { all: 1, category: 2, supplier: 3 };
  return matching
    .slice()
    .sort((a, b) => weight[b.scopeType] - weight[a.scopeType] || b.priority - a.priority)[0];
}
