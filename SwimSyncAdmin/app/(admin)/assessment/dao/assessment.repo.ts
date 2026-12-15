import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type LevelRow = DataOf<typeof loadLevels>[number];
type ClassSelected = DataOf<typeof loadActiveClasses>[number];
export type ClassRowIn = RlsNullable<
  Omit<ClassSelected, "coaches"> & {
    coaches: RlsNullable<NonNullable<ClassSelected["coaches"]>, "profiles"> | null;
  },
  "locations"
>;
export type EnrolmentRow = RlsNullable<DataOf<typeof loadEnrolments>[number], "students">;
export type ProgressRow = DataOf<typeof loadProgress>[number];

export function loadLevels() {
  return supabase
    .from("tenant_levels")
    .select("id, label, sort_order, tenant_level_skills(id, label, sort_order)")
    .order("sort_order");
}

export function loadGradeScale() {
  return supabase.from("skill_grade_levels").select("id, rank, label").order("rank");
}

export function loadActiveClasses() {
  return supabase
    .from("classes")
    .select(
      "id, title, day_of_week, start_time, is_active, coaches(profiles(full_name)), locations(name)"
    )
    .eq("is_active", true)
    .order("day_of_week")
    .order("start_time");
}

export function loadEnrolments(classIds: string[]) {
  return supabase
    .from("student_class_enrolments")
    .select("class_id, students(id, full_name, level_id)")
    .in("class_id", classIds)
    .eq("is_active", true);
}

export function loadProgress(studentIds: string[]) {
  return supabase
    .from("student_skill_progress")
    .select("student_id, skill_id, grade_level_id, graded_at")
    .in("student_id", studentIds);
}
