export type BatchStrategy = 'fifo' | 'fefo';

export type AllocatableBatch = {
  id: string;
  quantity: number;
  receivedAt: Date;
  expiresAt: Date | null;
};

export type BatchDeduction = {
  batchId: string;
  deducted: number;
  remaining: number;
};

function roundQty(value: number) {
  return Math.round(value * 1000) / 1000;
}

/**
 * Computes which batches should be deducted for a sale quantity according to FIFO or FEFO.
 * - FEFO: batches with earliest expiresAt first (null expiresAt last), tie-break by receivedAt.
 * - FIFO: batches with earliest receivedAt first.
 */
export function allocateBatchDeductions(
  batches: readonly AllocatableBatch[],
  quantity: number,
  strategy: BatchStrategy,
): BatchDeduction[] {
  const target = roundQty(quantity);
  if (target <= 0 || batches.length === 0) return [];

  const sorted = batches
    .filter((b) => b.quantity > 0)
    .slice()
    .sort((a, b) => {
      if (strategy === 'fefo') {
        const aExp = a.expiresAt ? a.expiresAt.getTime() : Number.POSITIVE_INFINITY;
        const bExp = b.expiresAt ? b.expiresAt.getTime() : Number.POSITIVE_INFINITY;
        if (aExp !== bExp) return aExp - bExp;
      }
      return a.receivedAt.getTime() - b.receivedAt.getTime();
    });

  let remainingToDeduct = target;
  const deductions: BatchDeduction[] = [];

  for (const batch of sorted) {
    if (remainingToDeduct <= 0) break;
    const take = roundQty(Math.min(batch.quantity, remainingToDeduct));
    if (take <= 0) continue;
    deductions.push({
      batchId: batch.id,
      deducted: take,
      remaining: roundQty(batch.quantity - take),
    });
    remainingToDeduct = roundQty(remainingToDeduct - take);
  }

  return deductions;
}

export function classifyBatchExpiry(
  expiresAt: Date | null,
  now: Date = new Date(),
  soonDays = 30,
): 'expired' | 'soon' | 'ok' | 'none' {
  if (!expiresAt) return 'none';
  const diffMs = expiresAt.getTime() - now.getTime();
  if (diffMs <= 0) return 'expired';
  if (diffMs <= soonDays * 24 * 60 * 60 * 1000) return 'soon';
  return 'ok';
}
