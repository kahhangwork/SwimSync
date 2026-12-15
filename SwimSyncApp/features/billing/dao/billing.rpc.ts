import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

export const claimInvoicePaid = (invoiceId: string) =>
  supabase.rpc("claim_invoice_paid", {
    p_invoice_id: invoiceId,
  });

export const fetchLiveBalances = () => supabase.rpc("package_live_balances");

export const fetchMyReferrals = () => supabase.rpc("my_referrals");

export const fetchPackageUsage = (packageId: string) =>
  supabase.rpc("package_usage", { p_package: packageId });

export type LiveBalanceRow = DataOf<typeof fetchLiveBalances>[number];
export type MyReferralRow = DataOf<typeof fetchMyReferrals>[number];
