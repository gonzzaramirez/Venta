export type CashMethodRow = {
  method: string;
  totalCents: number;
  count: number;
};

export type CashMovementRow = {
  type: 'in' | 'out';
  amountCents: number;
};

export type CashSessionSummary = {
  openingAmountCents: number;
  cashSoldCents: number;
  digitalSoldCents: number;
  totalSoldCents: number;
  cashInCents: number;
  cashOutCents: number;
  expectedCashCents: number;
  closingAmountCents: number | null;
  differenceCents: number | null;
};

/**
 * Summarizes a cash session separating physical cash (drawer) from digital payment methods.
 * Expected drawer cash = opening cash + cash sales + cash inflows - cash outflows.
 */
export function summarizeCashSession(
  openingAmountCents: number,
  byMethod: CashMethodRow[],
  closingAmountCents: number | null = null,
  movements: CashMovementRow[] = [],
): CashSessionSummary {
  let cashSoldCents = 0;
  let digitalSoldCents = 0;

  for (const row of byMethod) {
    const amount = row.totalCents ?? 0;
    if (row.method === 'cash') {
      cashSoldCents += amount;
    } else {
      digitalSoldCents += amount;
    }
  }

  let cashInCents = 0;
  let cashOutCents = 0;
  for (const movement of movements) {
    const amount = Math.max(0, movement.amountCents ?? 0);
    if (movement.type === 'in') {
      cashInCents += amount;
    } else {
      cashOutCents += amount;
    }
  }

  const totalSoldCents = cashSoldCents + digitalSoldCents;
  const expectedCashCents = openingAmountCents + cashSoldCents + cashInCents - cashOutCents;
  const differenceCents =
    closingAmountCents === null ? null : closingAmountCents - expectedCashCents;

  return {
    openingAmountCents,
    cashSoldCents,
    digitalSoldCents,
    totalSoldCents,
    cashInCents,
    cashOutCents,
    expectedCashCents,
    closingAmountCents,
    differenceCents,
  };
}
