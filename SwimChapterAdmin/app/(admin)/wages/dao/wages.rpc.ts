import { supabase } from "@/lib/supabase";
import type { Assert, DataOf, Extends, RlsNullable, Rpc } from "@/lib/database.overrides";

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

export const lessonPaidAs = (sessionId: string, coachId: string) =>
  supabase.rpc("coach_attribution_kind", { p_session_id: sessionId, p_coach_id: coachId });

export const presenceQuestions = (tenantId: string, month: string) =>
  supabase.rpc("month_presence_questions", { p_tenant: tenantId, p_month: month });
export type PresenceQuestion = RlsNullable<DataOf<typeof presenceQuestions>[number], "was_there">;

export const answerPresence = (sessionId: string, wasThere: boolean) =>
  supabase.rpc("answer_lesson_presence", { p_session: sessionId, p_was_there: wasThere });
