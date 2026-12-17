import { useState, useCallback, useRef } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  summariseSkillProgress,
  type GradeLevel,
  type LevelSkill,
} from "@/lib/skillProgress";
import { fetchStudentLevel, fetchGradeScale, fetchSkillProgress } from "../dao/grade.repo";
import type { StudentLevelRow } from "../dao/grade.repo";
import type { StudentInfo } from "../types";

export function useStudentGrades() {
  const { studentId } = useLocalSearchParams<{ id: string; studentId: string }>();

  const [loading, setLoading] = useState(true);
  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [skills, setSkills] = useState<LevelSkill[]>([]);
  const [scale, setScale] = useState<GradeLevel[]>([]);
  const [grades, setGrades] = useState<Record<string, string>>({});

  const loadToken = useRef(0);

  const loadData = useCallback(async () => {
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);

    const { data: s } = await fetchStudentLevel(studentId);
    if (!current()) return;

    if (!s) {
      setStudent(null);
      setLoading(false);
      return;
    }

    const level: StudentLevelRow["tenant_levels"] = s.tenant_levels;
    setStudent({
      full_name: s.full_name,
      tenant_id: s.tenant_id,
      level_label: level?.label ?? null,
      level_note: level?.note ?? null,
    });
    setSkills(
      [...((level?.tenant_level_skills as LevelSkill[]) ?? [])].map((sk) => ({
        id: sk.id,
        label: sk.label,
        sort_order: sk.sort_order,
      }))
    );

    const [{ data: scaleRows }, { data: progressRows }] = await Promise.all([
      fetchGradeScale(s.tenant_id),
      fetchSkillProgress(studentId),
    ]);
    if (!current()) return;

    setScale((scaleRows as GradeLevel[]) ?? []);
    setGrades(
      Object.fromEntries(
        (progressRows ?? []).map((p) => [p.skill_id, p.grade_level_id])
      )
    );
    setLoading(false);
  }, [studentId]);

  const summary = summariseSkillProgress(
    skills,
    Object.entries(grades).map(([skill_id, grade_level_id]) => ({ skill_id, grade_level_id })),
    scale
  );

  return {
    loading,
    student,
    skills,
    scale,
    loadData,
    summary,
  };
}
