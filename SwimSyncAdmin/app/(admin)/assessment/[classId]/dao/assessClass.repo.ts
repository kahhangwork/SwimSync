import { supabase } from "@/lib/supabase";
import type { StrokeCell } from "@/lib/assessment";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

import { loadEnrolments as loadForClasses } from "../../dao/assessment.repo";

export { loadGradeScale, loadLevels, loadProgress } from "../../dao/assessment.repo";
export type { LevelRow, ProgressRow } from "../../dao/assessment.repo";

export type ClassInfoRow = RlsNullable<DataOf<typeof loadClass>, "locations">;
export type EnrolmentRow = RlsNullable<DataOf<typeof loadEnrolments>[number], "students">;
export type StudentRow = NonNullable<EnrolmentRow["students"]>;

export async function loadClass(classId: string) {
  try {
    const { data, error } = await supabase
      .from("classes")
      .select("title, day_of_week, start_time, tenant_id, locations(name)")
      .eq("id", classId)
      .single();
    if (error || !data) throw new Error(error?.message);
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load the class." } };
  }
}

export async function loadEnrolments(classId: string) {
  const { data, error } = await loadForClasses([classId]);
  if (error) return { data: null, error };
  return { data: data.map(({ students }) => ({ students })), error: null };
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
