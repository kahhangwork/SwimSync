import { loadProgress } from "@/lib/assessmentReads.repo";

import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { StrokeCell } from "@/lib/assessment";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type ContactSelected = DataOf<typeof fetchStudentContact>;
type ContactParent = NonNullable<ContactSelected["parent_students"][number]["parents"]>;
export type ContactParentRow = RlsNullable<ContactParent, "profiles">;
export type ContactSelectRow = Omit<ContactSelected, "parent_students"> & {
  parent_students: { parents: ContactParentRow | null }[];
};


export const getCurrentUser = () => supabase.auth.getUser();

export const fetchActiveClasses = () =>
  readTableRows((from, to) => supabase
    .from("classes")
    .select("id, title, day_of_week, start_time", { count: "exact" })
    .eq("is_active", true)
    .order("title").order("id").range(from, to), row => row.id);

export const fetchClassColours = () =>
  readTableRows((from, to) => supabase
    .from("classes")
    .select("id, colour", { count: "exact" })
    .order("id").range(from, to), row => row.id);

export const fetchLevels = () =>
  supabase
    .from("tenant_levels")
    .select("id, label")
    .order("sort_order")
    .order("label");

export { loadLevels as fetchLevelsWithSkills, loadGradeScale as fetchGradeScale } from "@/lib/assessmentReads.repo";
export const fetchSkillProgress = (studentId: string) => loadProgress([studentId]);

export { updateStudentLevel } from "@/lib/studentLevel.repo";

export const upsertGrades = (cells: StrokeCell[]) =>
  supabase
    .from("student_skill_progress")
    .upsert(cells, { onConflict: "student_id,skill_id" });

export const clearGrade = (studentId: string, skillId: string) =>
  supabase
    .from("student_skill_progress")
    .delete()
    .eq("student_id", studentId)
    .eq("skill_id", skillId);


export const fetchStudentContact = (studentId: string) =>
  supabase
    .from("students")
    .select(
      `provisional_contact_name, provisional_contact_phone, provisional_contact_email,
         parent_students(parents(id, profiles(full_name, email, phone)))`
    )
    .eq("id", studentId)
    .single();

export const countPendingClaims = (studentId: string) =>
  supabase
    .from("student_claims")
    .select("id", { count: "exact", head: true })
    .eq("student_id", studentId)
    .eq("status", "pending");

export const updateStudentContact = (
  studentId: string,
  contact: {
    provisional_contact_name: string | null;
    provisional_contact_phone: string | null;
    provisional_contact_email: string | null;
  }
) => supabase.from("students").update(contact).eq("id", studentId).select("id").single();


export const countReferredBy = (parentId: string) =>
  supabase
    .from("referrals")
    .select("id", { count: "exact", head: true })
    .eq("referee_parent_id", parentId);

export const countConvertedReferrals = (parentId: string) =>
  supabase
    .from("referrals")
    .select("id", { count: "exact", head: true })
    .eq("referrer_parent_id", parentId)
    .eq("status", "converted");


export const fetchTenantPackageSettings = (userId: string) =>
  supabase
    .from("profiles")
    .select(
      "tenant_id, tenants!tenant_id(low_package_lessons, package_expiry_warning_days)"
    )
    .eq("id", userId)
    .single();

export const studentColumns = (tenant:string, hidden?:string[]) =>
  supabase.rpc("student_columns",{p_tenant:tenant,...(hidden ? {p_hidden:hidden} : {})});

export const studentDetails = (tenant:string,id:string) =>
  supabase.from("students").select(`
    id, notes, provisional_contact_name, provisional_contact_phone, provisional_contact_email,
    parent_students(parents(id,address,postal_code,profiles(full_name,email,phone))),
    student_class_enrolments(is_active,enrolled_at,unenrolled_at,classes(id,title))
  `).eq("id",id).eq("tenant_id",tenant).single();
