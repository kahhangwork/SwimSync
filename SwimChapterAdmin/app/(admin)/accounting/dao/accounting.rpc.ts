import { supabase } from "@/lib/supabase";
import type { Assert, DataOf, Extends, Rpc } from "@/lib/database.overrides";

export type AccountingMonthsArgs = { p_tenant: string };
type _CheckMonths = Assert<Extends<AccountingMonthsArgs, Rpc<"accounting_months">["Args"]>>;
export function accountingMonths(args: AccountingMonthsArgs) {
  return supabase.rpc("accounting_months", args);
}

export type AccountingSummaryArgs = { p_tenant: string; p_month: string };
type _CheckSummary = Assert<Extends<AccountingSummaryArgs, Rpc<"accounting_summary">["Args"]>>;
export function accountingSummary(args: AccountingSummaryArgs) {
  return supabase.rpc("accounting_summary", args);
}

export type AccountingSummaryRow = {
  [K in keyof DataOf<typeof accountingSummary>[number]]: DataOf<typeof accountingSummary>[number][K] | null;
};
