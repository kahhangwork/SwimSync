
export type CreditBalanceRow = { credit_balance: number | string | null };

export function totalFamilyCredit(rows: readonly CreditBalanceRow[]): number {
  return rows.reduce((sum, r) => sum + Number(r.credit_balance ?? 0), 0);
}
