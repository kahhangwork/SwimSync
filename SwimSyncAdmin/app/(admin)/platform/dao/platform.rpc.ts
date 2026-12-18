
import { supabase } from "@/lib/supabase";
import type { MoveShown } from "../types";

export function loadOverview() {
  return Promise.all([
    supabase.rpc("platform_tenant_overview"),
    supabase.rpc("platform_stranded_parents"),
  ]);
}

export function tenantAdmins(tenantId: string) {
  return supabase.rpc("platform_tenant_admins", { p_tenant_id: tenantId });
}

export function reassignOwner(tenantId: string, newOwnerProfileId: string) {
  return supabase.rpc("platform_reassign_owner", {
    p_tenant_id: tenantId,
    p_new_owner_profile_id: newOwnerProfileId,
  });
}

export function studentPackageCoverage() {
  return supabase.rpc("student_package_coverage");
}

export function reassignStudentTenant(studentId: string, tenantId: string, shown: MoveShown) {
  return supabase.rpc("reassign_student_tenant", {
    p_student_id: studentId,
    p_tenant_id: tenantId,
    p_shown: shown,
  });
}
