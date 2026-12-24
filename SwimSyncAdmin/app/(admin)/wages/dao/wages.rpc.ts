import { supabase } from "@/lib/supabase";
import type { Assert, Extends, Rpc } from "@/lib/database.overrides";

export type GenerateCoachPayoutsArgs = {
  p_tenant_id: string;
  p_period_month: string;
};
type _CheckGenerate = Assert<Extends<GenerateCoachPayoutsArgs, Rpc<"generate_coach_payouts">["Args"]>>;
export function generateCoachPayouts(args: GenerateCoachPayoutsArgs) {
  return supabase.rpc("generate_coach_payouts", args);
}

export type MarkPayoutPaidArgs = { p_payout_id: string; p_expected: number };
type _CheckMarkPaid = Assert<Extends<MarkPayoutPaidArgs, Rpc<"mark_payout_paid">["Args"]>>;
export function markPayoutPaid(args: MarkPayoutPaidArgs) {
  return supabase.rpc("mark_payout_paid", args);
}
