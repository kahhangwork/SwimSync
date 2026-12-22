import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";
import type { CoachPaySettings } from "../types";

export function loadCoachPaySettings(tenantId: string) {
  return supabase.from("tenants")
    .select("rain_pays_coach, wage_run_day")
    .eq("id", tenantId).single<CoachPaySettings>();
}

export function saveCoachPaySettings(tenantId: string, patch: Partial<CoachPaySettings>, seen: Partial<CoachPaySettings>) {
  return saveTenantSettings<CoachPaySettings>(tenantId, patch, seen, "rain_pays_coach, wage_run_day");
}
