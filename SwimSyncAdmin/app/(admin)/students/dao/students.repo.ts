
import { supabase } from "@/lib/supabase";
import type { StrokeCell } from "@/lib/assessment";
import { ilikeContains } from "@/lib/tableSearch";
import { ROW_LIMIT } from "../constants";
import type { SearchField } from "../types";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type StudentSelected = DataOf<typeof fetchStudents>[number];
type EnrolmentSelected = StudentSelected["student_class_enrolments"][number];
type ClassSelected = NonNullable<EnrolmentSelected["classes"]>;
type ClassEmbed = Omit<ClassSelected, "coaches"> & {
  coaches: RlsNullable<NonNullable<ClassSelected["coaches"]>, "profiles"> | null;
};
type ParentLinkSelected = StudentSelected["parent_students"][number];
type ParentEmbed = RlsNullable<NonNullable<ParentLinkSelected["parents"]>, "profiles">;
export type StudentSelectRow = Omit<StudentSelected, "student_class_enrolments" | "parent_students"> & {
  student_class_enrolments: (Omit<EnrolmentSelected, "classes"> & { classes: ClassEmbed | null })[];
  parent_students: { parents: ParentEmbed | null }[];
};
type ContactSelected = DataOf<typeof fetchStudentContact>;
type ContactParent = NonNullable<ContactSelected["parent_students"][number]["parents"]>;
export type ContactParentRow = RlsNullable<ContactParent, "profiles">;
export type ContactSelectRow = Omit<ContactSelected, "parent_students"> & {
  parent_students: { parents: ContactParentRow | null }[];
};


export const getCurrentUser = () => supabase.auth.getUser();


export function fetchStudents(term: string, searchField: SearchField) {
  const searchingParent = term !== "" && searchField === "parent";
  const parentEmbed = searchingParent
    ? "parent_students!inner(parents!inner(id, profiles!inner(full_name)))"
    : "parent_students(parents(id, profiles(full_name)))";

  let query = supabase
    .from("students")
    .select(`
        id, full_name, date_of_birth, gender, level_id, assignment_status, is_active, inactivated_at,
        tenant_levels(id, label),
        ${parentEmbed},
        student_class_enrolments(
          is_active,
          classes(id, title, day_of_week, start_time, coaches(profiles(full_name)))
        )
      `)
    .order("full_name")
    .limit(ROW_LIMIT);

  if (term !== "") {
    query =
      searchField === "parent"
        ? query.ilike("parent_students.parents.profiles.full_name", ilikeContains(term))
        : query.ilike("full_name", ilikeContains(term));
  }

  return query;
}

export const fetchAttendanceStudentIds = () =>
  supabase.from("attendance").select("student_id");



export const fetchActiveClasses = () =>
  supabase
    .from("classes")
    .select("id, title")
    .eq("is_active", true)
    .order("title");


export const fetchLevels = () =>
  supabase
    .from("tenant_levels")
    .select("id, label")
    .order("sort_order")
    .order("label");

export const fetchLevelsWithSkills = () =>
  supabase
    .from("tenant_levels")
    .select("id, label, sort_order, tenant_level_skills(id, label, sort_order)")
    .order("sort_order");

export const fetchGradeScale = () =>
  supabase.from("skill_grade_levels").select("id, rank, label").order("rank");

export const fetchSkillProgress = (studentId: string) =>
  supabase
    .from("student_skill_progress")
    .select("student_id, skill_id, grade_level_id, graded_at")
    .eq("student_id", studentId);

export const updateStudentLevel = (studentId: string, levelId: string | null) =>
  supabase.from("students").update({ level_id: levelId }).eq("id", studentId);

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

export const countStudents = (isActive: boolean) =>
  supabase.from("students").select("id", { count: "exact", head: true }).eq("is_active", isActive);

export const studentColumns = (tenant:string, hidden?:string[]) =>
  supabase.rpc("student_columns",{p_tenant:tenant,...(hidden ? {p_hidden:hidden} : {})});

export const postcodes = (tenant:string, ids:string[]) =>
  supabase.rpc("student_postcodes",{p_tenant:tenant,p_students:ids});

export const studentDetails = (tenant:string,id:string) =>
  supabase.from("students").select(`
    id, notes, provisional_contact_name, provisional_contact_phone, provisional_contact_email,
    parent_students(parents(id,address,postal_code,profiles(full_name,email,phone))),
    student_class_enrolments(is_active,enrolled_at,unenrolled_at,classes(title))
  `).eq("id",id).eq("tenant_id",tenant).single();
