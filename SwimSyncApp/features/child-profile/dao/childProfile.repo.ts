import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export const fetchStudentProfile = (id: string) =>
  supabase
    .from("students")
    .select(`
        id,
        full_name,
        date_of_birth,
        gender,
        tenant_id,
        tenant_levels(label, note, tenant_level_skills(id, label, sort_order)),
        notes,
        assignment_status,
        is_active,
        student_class_enrolments(
          is_active,
          classes(
            day_of_week,
            start_time,
            end_time,
            locations(name, address, notes),
            coaches(
              profiles(full_name)
            )
          )
        )
      `)
    .eq("id", id)
    .single();

export const fetchPackageOwner = (packageId: string) =>
  supabase
    .from("parent_packages")
    .select("student_id")
    .eq("id", packageId)
    .maybeSingle();

export const fetchParentLink = (id: string) =>
  supabase
    .from("parent_students")
    .select("parent_id")
    .eq("student_id", id)
    .single();

export const fetchOutstandingInvoices = (parentId: string, tenantId: string) =>
  supabase
    .from("invoices")
    .select("net_amount")
    .eq("parent_id", parentId)
    .eq("status", "outstanding")
    .eq("tenant_id", tenantId);

export const fetchParentBalances = (parentId: string, tenantId: string) =>
  supabase
    .from("parents")
    .select("parent_tenant_balances(credit_balance)")
    .eq("id", parentId)
    .eq("parent_tenant_balances.tenant_id", tenantId)
    .single();

export const fetchGradeScale = (tenantId: string) =>
  supabase
    .from("skill_grade_levels")
    .select("id, rank, label")
    .eq("tenant_id", tenantId)
    .order("rank");

export const fetchSkillProgress = (id: string) =>
  supabase
    .from("student_skill_progress")
    .select("skill_id, grade_level_id")
    .eq("student_id", id);

type StudentData = DataOf<typeof fetchStudentProfile>;
type EnrolmentData = StudentData["student_class_enrolments"][number];
type ClassData = NonNullable<EnrolmentData["classes"]>;
type CoachData = NonNullable<ClassData["coaches"]>;
export type ProfileClassRow = Omit<RlsNullable<ClassData, "locations">, "coaches"> & {
  coaches: RlsNullable<CoachData, "profiles"> | null;
};
export type ProfileEnrolmentRow = Omit<EnrolmentData, "classes"> & { classes: ProfileClassRow | null };
export type StudentProfileRow = Omit<RlsNullable<StudentData, "tenant_levels">, "student_class_enrolments"> & {
  student_class_enrolments: ProfileEnrolmentRow[];
};
export type OutstandingInvoiceRow = DataOf<typeof fetchOutstandingInvoices>[number];
export type ParentBalancesRow = DataOf<typeof fetchParentBalances>;
export type SkillProgressRow = DataOf<typeof fetchSkillProgress>[number];
