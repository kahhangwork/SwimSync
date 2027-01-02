import { readTableRows } from "@/lib/readTableRows";
import { checkedId, readPlatformList, scopedRows } from "./platform.repo";
import { supabase } from "@/lib/supabase";
import type { MoveShown } from "../types";

export function loadOverview() {
  return Promise.all([
    readPlatformList(() => readTableRows((from, to) =>
      supabase.rpc("platform_tenant_overview", {}, { count: "exact" })
        .order("display_name").order("tenant_id").range(from, to), row => checkedId(row.tenant_id))),
    readPlatformList(() => readTableRows((from, to) =>
      supabase.rpc("platform_stranded_parents", {}, { count: "exact" })
        .order("joined_at", { ascending: false }).order("parent_id").range(from, to), row => checkedId(row.parent_id))),
  ]);
}

export function tenantAdmins(tenantId: string) {
  return readPlatformList(() => readTableRows((from, to) =>
    supabase.rpc("platform_tenant_admins", { p_tenant_id: tenantId }, { count: "exact" })
      .order("full_name").order("profile_id").range(from, to), row => {
    if (typeof row.is_owner !== "boolean" || typeof row.is_disabled !== "boolean" ||
      typeof row.email !== "string" || typeof row.full_name !== "string") throw new Error("Incomplete admin details.");
    return checkedId(row.profile_id);
  }));
}

export function reassignOwner(tenantId: string, newOwnerProfileId: string) {
  return supabase.rpc("platform_reassign_owner", {
    p_tenant_id: tenantId,
    p_new_owner_profile_id: newOwnerProfileId,
  });
}

export function resetTwoStep(profileId: string, approvedBy: string) {
  return supabase.rpc("platform_reset_two_step", { p_profile_id: profileId, p_approved_by: approvedBy });
}

export function studentPackageCoverage(studentIds: string[]) {
  return scopedRows(studentIds, batch =>
    readTableRows((from, to) => supabase.rpc("student_package_coverage", {}, { count: "exact" })
      .in("student_id", batch).order("student_id").order("parent_id").order("tenant_id").range(from, to), row => {
      if (!["package", "mixed", "ad_hoc"].includes(row.coverage)) throw new Error("Incomplete package coverage.");
      return [row.student_id, row.parent_id, row.tenant_id].map(checkedId).join(":");
    }), row => row.student_id);
}

export function reassignStudentTenant(studentId: string, tenantId: string, shown: MoveShown) {
  return supabase.rpc("reassign_student_tenant", {
    p_student_id: studentId,
    p_tenant_id: tenantId,
    p_shown: shown,
  });
}
