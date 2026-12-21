
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useRef, useState } from "react";
import type {
  GradeLevel as SkillGradeLevel,
  GradeWrites,
  Level as SkillLevel,
  RosterStudent,
} from "@/lib/assessment";
import * as repo from "../dao/students.repo";
import type { StudentRow } from "../types";

export const gradeWrites: GradeWrites = {
  upsertGrades: repo.upsertGrades,
  clearGrade: repo.clearGrade,
  promoteStudent: repo.updateStudentLevel,
};

export function useGrading(reload: () => Promise<void>) {
  const [levels, setLevels] = useState<{ id: string; label: string }[]>([]);
  const [gradingFor, setGradingFor] = useState<StudentRow | null>(null);
  const [gradeLevels, setGradeLevels] = useState<SkillLevel[]>([]);
  const [gradeScale, setGradeScale] = useState<SkillGradeLevel[]>([]);
  const [gradeRoster, setGradeRoster] = useState<RosterStudent[]>([]);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [savingLevelFor, setSavingLevelFor] = useState<string | null>(null);
  const [levelError, setLevelError] = useState<string | null>(null);

  async function loadLevels() {
    const { data } = await repo.fetchLevels();
    setLevels(data ?? []);
  }

  const active = useRef<StudentRow | null>(null);
  const loadGrades = useGuardedLoad(async (isStale, student: StudentRow, outcome?: string, promotedTo?: string) => {
    if (!outcome) setGradeRoster([]);
    active.current = promotedTo ? { ...student, level_id: promotedTo } : student;
    setGradingFor(active.current);
    setGradeLoading(true);
    setGradeError(null);

    const [levelsRes, scaleRes, progRes] = await Promise.all([
      repo.fetchLevelsWithSkills(),
      repo.fetchGradeScale(),
      repo.fetchSkillProgress(student.id),
    ]);

    if (isStale() || !active.current) return;
    const failed = levelsRes.error || scaleRes.error || progRes.error;
    if (failed) {
      setGradeError((outcome ? outcome + " " : "") + failed.message);
      setGradeLoading(false);
      return;
    }

    setGradeLevels(
      (levelsRes.data ?? []).map((l) => ({
        id: l.id,
        label: l.label,
        sort_order: l.sort_order,
        skills: l.tenant_level_skills ?? [],
      }))
    );
    setGradeScale((scaleRes.data ?? []) as SkillGradeLevel[]);
    setGradeRoster([
      {
        id: student.id,
        full_name: student.full_name,
        level_id: promotedTo ?? student.level_id,
        progress: progRes.data ?? [],
      },
    ]);
    setGradeLoading(false);
  });

  async function openGrading(student: StudentRow, outcome?: string, promotedTo?: string) {
    const current = !outcome || active.current === student;
    await Promise.all([current && loadGrades(student, outcome, promotedTo), promotedTo && reload()]);
  }

  async function setLevel(student: StudentRow, levelId: string | null) {
    setSavingLevelFor(student.id);
    setLevelError(null);
    const { error } = await repo.updateStudentLevel(student.id, levelId, student.level_id);
    if (error) {
      setSavingLevelFor(null);
      setLevelError(
        error.code === "23514"
          ? "That level belongs to a different business."
          : `Could not update ${student.full_name}'s level. Reload before trying again.`
      );
      return;
    }
    try {
      await reload();
    } finally {
      setSavingLevelFor(null);
    }
  }

  return {
    levels,
    loadLevels,
    gradingFor,
    gradeLevels,
    gradeScale,
    gradeRoster,
    gradeLoading,
    gradeError,
    savingLevelFor,
    levelError,
    openGrading,
    closeGrading: () => {
      active.current = null;
      setGradingFor(null);
      setGradeError(null);
    },
    setLevel,
  };
}

export type GradingState = ReturnType<typeof useGrading>;
