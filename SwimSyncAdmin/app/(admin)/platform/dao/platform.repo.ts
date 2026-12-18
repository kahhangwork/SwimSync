
import { supabase } from "@/lib/supabase";
import { ilikeContains, orIlike } from "@/lib/tableSearch";
import { ROW_LIMIT } from "../constants";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type FamilyMembershipRow = RlsNullable<DataOf<typeof searchFamilyMemberships>[number], "tenants">;
export type FamilyChildRow = RlsNullable<DataOf<typeof childrenOfParents>[number], "students">;

export function currentUser() {
  return supabase.auth.getUser();
}

export function profileRole(userId: string) {
  return supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
}

export function childrenOfParents(parentIds: string[]) {
  return supabase
    .from("parent_students")
    .select("parent_id, students(full_name, is_active, tenant_id)")
    .in(
      "parent_id",
      parentIds.length ? parentIds : ["00000000-0000-0000-0000-000000000000"]
    );
}

export function searchFamilyMemberships(term: string) {
  return supabase
    .from("parent_tenants")
    .select(
      "parent_id, tenant_id, is_active, tenants(display_name), parents!inner(profile_id, profiles!inner(full_name, email))"
    )
    .or(orIlike(["full_name", "email"], term), {
      referencedTable: "parents.profiles",
    })
    .limit(ROW_LIMIT);
}

export function searchStudents(term: string) {
  return supabase
    .from("students")
    .select("id, full_name, tenant_id, assignment_status, is_active")
    .ilike("full_name", ilikeContains(term))
    .limit(25);
}

export function parentLinksForStudent(studentId: string) {
  return supabase
    .from("parent_students")
    .select("parent_id")
    .eq("student_id", studentId);
}

export function activeClassesForStudent(studentId: string) {
  return supabase
    .from("student_class_enrolments")
    .select("id, classes(title)")
    .eq("student_id", studentId)
    .eq("is_active", true);
}

export function parentsWithAnotherChildAt(
  tenantId: string,
  parentIds: string[],
  movingStudentId: string
) {
  return supabase
    .from("parent_students")
    .select("parent_id, students!inner(id)")
    .in("parent_id", parentIds)
    .neq("student_id", movingStudentId)
    .eq("students.tenant_id", tenantId)
    .eq("students.is_active", true);
}

export function familyCreditAt(tenantId: string, parentIds: string[]) {
  return supabase
    .from("parent_tenant_balances")
    .select("parent_id, credit_balance")
    .eq("tenant_id", tenantId)
    .in("parent_id", parentIds);
}
