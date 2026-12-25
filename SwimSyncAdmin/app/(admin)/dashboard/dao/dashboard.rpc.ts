import { supabase } from "@/lib/supabase";

export function packageMonthFunding(tenantId: string) {
  return supabase.rpc("package_month_funding", { p_tenant: tenantId });
}

export function studentPackageCoverage() {
  return supabase.rpc("student_package_coverage");
}

export function repeatedMisses(tenantId: string) {
  return supabase.rpc("repeated_misses", { p_tenant: tenantId });
}

export function progressReviewCount() {
  return supabase.rpc("progress_review_count");
}

export function lastMonthCollected() {
  return supabase.rpc("last_month_collected");
}
