import { supabase } from "@/lib/supabase";

export function setAbsenceCharging(tenantId: string, enabled: boolean, noticeHours: number, seenId: number | null) {
  return supabase.rpc("set_absence_charging", {
    p_tenant: tenantId,
    p_enabled: enabled,
    p_notice_hours: noticeHours,
    p_seen_id: seenId,
  });
}
