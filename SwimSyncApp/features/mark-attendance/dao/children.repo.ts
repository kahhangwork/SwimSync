import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export const fetchChildDetails = (ids: string[]) =>
  supabase
    .from("students")
    .select("id, full_name, date_of_birth, notes, tenant_levels(label)")
    .in("id", ids);

export const fetchChild = (id: string) =>
  supabase
    .from("students")
    .select(
      "id, full_name, date_of_birth, notes, tenant_id, tenant_levels(label, note, tenant_level_skills(id, label, sort_order))"
    )
    .eq("id", id)
    .single();

export const fetchChildClasses = (id: string) =>
  supabase
    .from("student_class_enrolments")
    .select("class_id, classes(title, day_of_week, start_time)")
    .eq("student_id", id)
    .eq("is_active", true);

export const fetchLastMarks = (id: string, today: string) =>
  supabase
    .from("lesson_sessions")
    .select("session_date, attendance!inner(status)")
    .eq("attendance.student_id", id)
    .lte("session_date", today)
    .order("session_date", { ascending: false })
    .limit(4);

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

export type ChildDetailRow = RlsNullable<DataOf<typeof fetchChildDetails>[number], "tenant_levels">;
export type ChildRow = RlsNullable<DataOf<typeof fetchChild>, "tenant_levels">;
export type ChildClassRow = RlsNullable<DataOf<typeof fetchChildClasses>[number], "classes">;
