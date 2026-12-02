export type ProfitabilitySummary = {
  revenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  grossMarginPercent: number | null;
  expensesCents: number;
  netProfitCents: number;
  netMarginPercent: number | null;
};

export function computeProfitability(input: {
  revenueCents: number;
  cogsCents: number;
  expensesCents: number;
}): ProfitabilitySummary {
  const revenueCents = Math.round(input.revenueCents);
  const cogsCents = Math.round(input.cogsCents);
  const expensesCents = Math.round(input.expensesCents);
  const grossProfitCents = revenueCents - cogsCents;
  const netProfitCents = grossProfitCents - expensesCents;

  const grossMarginPercent =
    revenueCents > 0 ? Math.round((grossProfitCents / revenueCents) * 1000) / 10 : null;
  const netMarginPercent =
    revenueCents > 0 ? Math.round((netProfitCents / revenueCents) * 1000) / 10 : null;

  return {
    revenueCents,
    cogsCents,
    grossProfitCents,
    grossMarginPercent,
    expensesCents,
    netProfitCents,
    netMarginPercent,
  };
}
