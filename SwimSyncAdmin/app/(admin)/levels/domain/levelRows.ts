import type { Level, Skill } from "../types";
import type { LevelSelectRow } from "../dao/levels.repo";

export function toLevels(data: LevelSelectRow[] | null): Level[] {
  return (data ?? []).map((l) => ({
    id: l.id,
    label: l.label,
    sort_order: l.sort_order,
    note: l.note,
    student_count: (l.students ?? []).filter((s) => s.is_active).length,
    inactive_count: (l.students ?? []).filter((s) => !s.is_active).length,
    skills: [...(l.tenant_level_skills ?? [])].sort(
      (a: Skill, b: Skill) =>
        a.sort_order - b.sort_order || a.label.localeCompare(b.label)
    ),
  }));
}
