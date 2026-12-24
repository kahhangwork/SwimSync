import { useCallback, useRef, useState } from "react";
import { summariseSkillProgress } from "@/lib/skillProgress";
import { fetchGradeScale, fetchLevelSkills, fetchSkillGrades, type LevelSkillsRow } from "../dao/skills.repo";
import type { SkillCount } from "../types";

const LOADING: SkillCount = { status: "loading", done: 0, total: 0 };
const FAILED: SkillCount = { status: "failed", done: 0, total: 0 };

async function read(studentId: string): Promise<SkillCount> {
  const [level, grades] = await Promise.all([fetchLevelSkills(studentId), fetchSkillGrades(studentId)]);
  if (level.error || !level.data || grades.error) return FAILED;
  const row: LevelSkillsRow = level.data;
  const scale = await fetchGradeScale(row.tenant_id);
  if (scale.error) return FAILED;
  const sum = summariseSkillProgress(row.tenant_levels?.tenant_level_skills ?? [], grades.data ?? [], scale.data ?? []);
  return { status: "ready", done: sum.doneCount, total: sum.total };
}

export function useSkillCount(studentId: string) {
  const [held, setHeld] = useState({ studentId, skills: LOADING });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const asked = latest.current + 1;
    latest.current = asked;
    const skills = await read(studentId);
    if (asked === latest.current) setHeld({ studentId, skills });
  }, [studentId]);

  return { skills: held.studentId === studentId ? held.skills : LOADING, reload };
}
