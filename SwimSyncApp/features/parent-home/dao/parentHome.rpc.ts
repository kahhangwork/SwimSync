
import { supabase } from "@/lib/supabase";

export const fetchPackageCoverage = () => supabase.rpc("student_package_coverage");

export const dismissStudentClaim = (id: string) =>
  supabase.rpc("dismiss_student_claim", { p_claim_id: id });

export const joinTenantByCode = (code: string) =>
  supabase.rpc("join_tenant_by_code", {
    p_code: code,
  });
