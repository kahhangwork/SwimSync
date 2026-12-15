import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

type CoachSelected = DataOf<typeof loadCoaches>[number];
type CoachProfile = NonNullable<CoachSelected["profiles"]>;
export type CoachSelectRow = Omit<CoachSelected, "profiles"> & {
  profiles: CoachProfile | CoachProfile[] | null;
};
export type PayoutSelectRow = DataOf<typeof loadPayouts>[number];
export type LessonSessionSelectRow = DataOf<typeof loadLessonSessionsForClasses>[number];

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadProfileTenant(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
}

export function loadTenantPolicy(tenantId: string) {
  return supabase
    .from("tenants")
    .select("rain_pays_coach, wage_run_day")
    .eq("id", tenantId)
    .maybeSingle();
}

export function updateTenant(tenantId: string, patch: Record<string, unknown>) {
  return supabase.from("tenants").update(patch).eq("id", tenantId);
}

export function loadCoaches(tid: string) {
  return supabase
    .from("coaches")
    .select("id, profiles(full_name), coach_rates(amount, unit_minutes, effective_from, role)")
    .eq("tenant_id", tid);
}

export function loadPayouts(tenantId: string, period: string) {
  return supabase
    .from("coach_payouts")
    .select(
      "id, coach_id, gross_amount, status, coach_payout_items(id, lesson_session_id, class_title, session_date, basis, minutes, amount, is_adjustment, original_period)"
    )
    .eq("tenant_id", tenantId)
    .eq("period_month", period);
}

export function loadSessionCoaches(tenantId: string) {
  return supabase
    .from("session_coaches")
    .select("lesson_session_id, coach_id")
    .eq("tenant_id", tenantId);
}

export function loadClassShadowCoaches(tenantId: string) {
  return supabase
    .from("class_shadow_coaches")
    .select("class_id, coach_id, effective_from, effective_to")
    .eq("tenant_id", tenantId);
}

export function loadSessionCoachAbsences(tenantId: string) {
  return supabase
    .from("session_coach_absences")
    .select("lesson_session_id, coach_id")
    .eq("tenant_id", tenantId);
}

export function loadLessonSessionsForClasses(classIds: string[]) {
  return supabase
    .from("lesson_sessions")
    .select("id, class_id, session_date")
    .in("class_id", classIds);
}

export type CoachRateInsert = {
  coach_id: string;
  amount: number;
  unit_minutes: number;
  effective_from: string;
  role: "main" | "shadow";
};
export function insertCoachRate(row: CoachRateInsert) {
  return supabase.from("coach_rates").insert(row);
}
