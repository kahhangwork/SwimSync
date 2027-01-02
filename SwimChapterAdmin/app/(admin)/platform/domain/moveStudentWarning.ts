
export type CreditBalanceRow = {
  parent_id: string;
  credit_balance: number | string | null;
};

export function creditAfterMove(
  rows: readonly CreditBalanceRow[],
  parentsStillThere: ReadonlySet<string>
): { credit: number; strandedCredit: number } {
  let credit = 0;
  let strandedCredit = 0;
  for (const r of rows) {
    const amount = Number(r.credit_balance ?? 0);
    credit += amount;
    if (!parentsStillThere.has(r.parent_id)) strandedCredit += amount;
  }
  return { credit, strandedCredit };
}
