import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";
import { ITEM_LIMIT } from "../constants";

export const fetchMyPayouts = (profileId: string) =>
  supabase
    .from("coach_payouts")
    .select("id, period_month, gross_amount, status, coaches!inner(profile_id)")
    .eq("coaches.profile_id", profileId)
    .order("period_month", { ascending: false })
    .limit(12);

export const fetchPayoutItems = (payoutIds: string[]) =>
  supabase
    .from("coach_payout_items")
    .select("payout_id, class_title, session_date, amount, is_adjustment, original_period")
    .in(
      "payout_id",
      payoutIds
    )
    .limit(ITEM_LIMIT);

export type MyPayoutRow = DataOf<typeof fetchMyPayouts>[number];
export type PayoutItemRow = DataOf<typeof fetchPayoutItems>[number];
