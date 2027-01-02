import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export const fetchLevelSkills = (studentId: string) =>
  supabase
    .from("students")
    .select("tenant_id, tenant_levels(tenant_level_skills(id, label, sort_order))")
    .eq("id", studentId)
    .single();

export const fetchSkillGrades = (studentId: string) =>
  supabase
    .from("student_skill_progress")
    .select("skill_id, grade_level_id")
    .eq("student_id", studentId);

export const fetchGradeScale = (tenantId: string) =>
  supabase
    .from("skill_grade_levels")
    .select("id, rank, label")
    .eq("tenant_id", tenantId)
    .order("rank");

export type LevelSkillsRow = RlsNullable<DataOf<typeof fetchLevelSkills>, "tenant_levels">;
