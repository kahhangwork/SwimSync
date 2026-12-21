
export type GradeLevel = { id: string; rank: number; label: string };

export type Skill = { id: string; label: string; sort_order: number };

export type Level = {
  id: string;
  label: string;
  sort_order: number;
  skills: Skill[];
};

export type Progress = {
  skill_id: string;
  grade_level_id: string;
  graded_at: string;
};

export type RosterStudent = {
  id: string;
  full_name: string;
  level_id: string | null;
  progress: Progress[];
};

export type Cell = {
  skill: Skill;
  grade: GradeLevel | null;
  done: boolean;
  fresh: boolean;
  gradedAt: string | null;
};

export type StudentRow = {
  student: RosterStudent;
  cells: Cell[];
  freshCount: number;
  total: number;
  noSkills: boolean;
  assessedThisRound: boolean;
  promotedThisRound: boolean;
};

export type LevelGroup = {
  level: Level | null;
  rows: StudentRow[];
};

export function isFreshGrade(
  gradedAt: string | null | undefined,
  since: string
): boolean {
  if (!gradedAt) return false;
  const t = Date.parse(gradedAt);
  const from = Date.parse(`${since}T00:00:00+08:00`);
  if (Number.isNaN(t) || Number.isNaN(from)) return false;
  return t >= from;
}

export function topGradeOf(scale: GradeLevel[]): GradeLevel | null {
  if (scale.length === 0) return null;
  return scale.reduce((hi, g) => (g.rank > hi.rank ? g : hi));
}

export function buildStudentRow(
  student: RosterStudent,
  level: Level | null,
  scale: GradeLevel[],
  since: string
): StudentRow {
  const gradeById = new Map(scale.map((g) => [g.id, g]));
  const bySkill = new Map(student.progress.map((p) => [p.skill_id, p]));
  const top = topGradeOf(scale);

  const skills = [...(level?.skills ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)
  );

  const cells: Cell[] = skills.map((skill) => {
    const row = bySkill.get(skill.id) ?? null;
    const grade = row ? gradeById.get(row.grade_level_id) ?? null : null;
    return {
      skill,
      grade,
      done: grade != null && top != null && grade.rank === top.rank,
      fresh: grade != null && isFreshGrade(row?.graded_at, since),
      gradedAt: row?.graded_at ?? null,
    };
  });

  const total = cells.length;
  const freshCount = cells.filter((c) => c.fresh).length;
  const noSkills = total === 0;

  const assessedThisRound = !noSkills && freshCount === total;

  const currentSkillIds = new Set(skills.map((s) => s.id));
  const promotedThisRound = student.progress.some(
    (p) => !currentSkillIds.has(p.skill_id) && isFreshGrade(p.graded_at, since)
  );

  return {
    student,
    cells,
    freshCount,
    total,
    noSkills,
    assessedThisRound,
    promotedThisRound,
  };
}

export function groupRosterByLevel(
  roster: RosterStudent[],
  levels: Level[],
  scale: GradeLevel[],
  since: string
): LevelGroup[] {
  const byId = new Map(levels.map((l) => [l.id, l]));
  const ordered = [...levels].sort(
    (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)
  );
  const byName = (a: RosterStudent, b: RosterStudent) =>
    a.full_name.localeCompare(b.full_name);

  const groups: LevelGroup[] = [];

  for (const level of ordered) {
    const members = roster.filter((s) => s.level_id === level.id).sort(byName);
    if (members.length === 0) continue;
    groups.push({
      level,
      rows: members.map((s) => buildStudentRow(s, level, scale, since)),
    });
  }

  const unlevelled = roster
    .filter((s) => s.level_id == null || !byId.has(s.level_id))
    .sort(byName);

  if (unlevelled.length > 0) {
    groups.push({
      level: null,
      rows: unlevelled.map((s) => buildStudentRow(s, null, scale, since)),
    });
  }

  return groups;
}

export type RoundProgress = {
  gradedSkills: number;
  totalSkills: number;
  assessedStudents: number;
  totalStudents: number;
  blockedStudents: number;
};

export function roundProgress(groups: LevelGroup[]): RoundProgress {
  const rows = groups.flatMap((g) => g.rows);
  return {
    gradedSkills: rows.reduce((n, r) => n + r.freshCount, 0),
    totalSkills: rows.reduce((n, r) => n + r.total, 0),
    assessedStudents: rows.filter((r) => r.assessedThisRound).length,
    totalStudents: rows.length,
    blockedStudents: rows.filter((r) => r.noSkills).length,
  };
}

export function canPromote(row: StudentRow): boolean {
  if (row.noSkills) return false;
  return row.cells.every((c) => c.done && c.fresh);
}

export function nextLevel(levels: Level[], currentLevelId: string | null): Level | null {
  if (!currentLevelId) return null;
  const ordered = [...levels].sort(
    (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)
  );
  const i = ordered.findIndex((l) => l.id === currentLevelId);
  if (i === -1 || i === ordered.length - 1) return null;
  return ordered[i + 1];
}

export type StrokeCell = {
  student_id: string;
  skill_id: string;
  tenant_id: string;
  grade_level_id: string;
};

type WriteResult = PromiseLike<{ error: { message: string } | null }>;
export type GradeWrites = {
  upsertGrades: (cells: StrokeCell[]) => WriteResult;
  clearGrade: (studentId: string, skillId: string) => WriteResult;
  promoteStudent: (studentId: string, levelId: string, currentLevel: string) => WriteResult;
};

export function dedupeStroke(cells: StrokeCell[]): StrokeCell[] {
  const lastIndex = new Map<string, number>();
  cells.forEach((c, i) => lastIndex.set(`${c.student_id}:${c.skill_id}`, i));
  return cells.filter(
    (c, i) => lastIndex.get(`${c.student_id}:${c.skill_id}`) === i
  );
}

export function optimisticGradedAt(
  existing: { grade_level_id: string; graded_at: string } | undefined,
  gradeLevelId: string,
  writtenThisSession: boolean,
  nowIso: string
): string {
  if (writtenThisSession) return nowIso;
  if (existing && existing.grade_level_id === gradeLevelId) return existing.graded_at;
  return nowIso;
}

export function gridVisibleWhileLoading(
  loading: boolean,
  loadedFor: string | null,
  current: string
): boolean {
  return !loading || loadedFor === current;
}
