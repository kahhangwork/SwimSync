import { supabase } from "@/lib/supabase";
import type { StrokeCell } from "@/lib/assessment";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type ClassInfoRow = RlsNullable<DataOf<typeof loadClass>, "locations">;
export type LevelRow = DataOf<typeof loadLevels>[number];
export type EnrolmentRow = RlsNullable<DataOf<typeof loadEnrolments>[number], "students">;
export type StudentRow = NonNullable<EnrolmentRow["students"]>;
export type ProgressRow = DataOf<typeof loadProgress>[number];

export function loadClass(classId: string) {
  return supabase
    .from("classes")
    .select("title, day_of_week, start_time, tenant_id, locations(name)")
    .eq("id", classId)
    .single();
}

export function loadLevels() {
  return supabase
    .from("tenant_levels")
    .select("id, label, sort_order, tenant_level_skills(id, label, sort_order)")
    .order("sort_order");
}

export function loadGradeScale() {
  return supabase.from("skill_grade_levels").select("id, rank, label").order("rank");
}

export function loadEnrolments(classId: string) {
  return supabase
    .from("student_class_enrolments")
    .select("students(id, full_name, level_id)")
    .eq("class_id", classId)
    .eq("is_active", true);
}

export function loadProgress(studentIds: string[]) {
  return supabase
    .from("student_skill_progress")
    .select("student_id, skill_id, grade_level_id, graded_at")
    .in("student_id", studentIds);
}


export function upsertGrades(cells: StrokeCell[]) {
  return supabase
    .from("student_skill_progress")
    .upsert(cells, { onConflict: "student_id,skill_id" });
}

export function clearGrade(studentId: string, skillId: string) {
  return supabase
    .from("student_skill_progress")
    .delete()
    .eq("student_id", studentId)
    .eq("skill_id", skillId);
}

export function promoteStudent(studentId: string, levelId: string) {
  return supabase
    .from("students")
    .update({ level_id: levelId })
    .eq("id", studentId);
}
