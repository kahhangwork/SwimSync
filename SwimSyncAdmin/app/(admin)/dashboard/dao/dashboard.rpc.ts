import { supabase } from "@/lib/supabase";

export function packageMonthFunding(tenantId: string) {
  return supabase.rpc("package_month_funding", { p_tenant: tenantId });
}

export function regenerateJoinCode(tenantId: string) {
  return supabase.rpc("regenerate_join_code", { p_tenant_id: tenantId });
}

export function studentPackageCoverage() {
  return supabase.rpc("student_package_coverage");
}
