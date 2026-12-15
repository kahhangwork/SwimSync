
export type GradeLevel = { id: string; rank: number; label: string };

export type LevelSkill = { id: string; label: string; sort_order: number };

export type ProgressRow = { skill_id: string; grade_level_id: string };

export type SkillWithGrade = {
  id: string;
  label: string;
  grade: GradeLevel | null;
  done: boolean;
};

export type SkillSummary = {
  skills: SkillWithGrade[];
  doneCount: number;
  total: number;
  topGradeLabel: string | null;
};

export function topGrade(scale: GradeLevel[]): GradeLevel | null {
  if (scale.length === 0) return null;
  return scale.reduce((hi, g) => (g.rank > hi.rank ? g : hi));
}

export function summariseSkillProgress(
  skills: LevelSkill[],
  progress: ProgressRow[],
  scale: GradeLevel[]
): SkillSummary {
  const gradeById = new Map(scale.map((g) => [g.id, g]));
  const gradeBySkill = new Map(progress.map((p) => [p.skill_id, p.grade_level_id]));
  const top = topGrade(scale);

  const ordered = [...skills].sort(
    (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)
  );

  const withGrades: SkillWithGrade[] = ordered.map((s) => {
    const gradeId = gradeBySkill.get(s.id);
    const grade = gradeId ? gradeById.get(gradeId) ?? null : null;
    return {
      id: s.id,
      label: s.label,
      grade,
      done: grade != null && top != null && grade.rank === top.rank,
    };
  });

  return {
    skills: withGrades,
    doneCount: withGrades.filter((s) => s.done).length,
    total: withGrades.length,
    topGradeLabel: top?.label ?? null,
  };
}

export function cycleGrade(
  current: GradeLevel | null,
  scale: GradeLevel[]
): GradeLevel | null {
  if (scale.length === 0) return null;
  const ranked = [...scale].sort((a, b) => a.rank - b.rank);
  if (current == null) return ranked[0];
  const idx = ranked.findIndex((g) => g.id === current.id);
  if (idx === -1) return ranked[0];
  return idx === ranked.length - 1 ? null : ranked[idx + 1];
}
