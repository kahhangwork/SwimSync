import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { todayInSg } from "@/lib/lessonDates";
import {
  groupRosterByLevel,
  roundProgress,
  type GradeLevel,
  type GradeWrites,
  type Level,
  type RosterStudent,
} from "@/lib/assessment";
import * as repo from "../dao/assessClass.repo";
import { percentGraded, studentsOf, toClassInfo, toLevels, toRoster } from "./assessClassRows";
import type { ClassInfo } from "../types";

const gradeWrites: GradeWrites = {
  upsertGrades: repo.upsertGrades,
  clearGrade: repo.clearGrade,
  promoteStudent: repo.promoteStudent,
};

export function useAssessClass() {
  const params = useParams<{ classId: string }>();
  const search = useSearchParams();
  const classId = params.classId;

  const [since, setSince] = useState<string>(
    () => search.get("since") || todayInSg()
  );

  const [info, setInfo] = useState<ClassInfo | null>(null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [scale, setScale] = useState<GradeLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const loadToken = useRef(0);

  const load = useCallback(async () => {
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);
    setError(null);

    const [classRes, levelsRes, scaleRes, enrolRes] = await Promise.all([
      repo.loadClass(classId),
      repo.loadLevels(),
      repo.loadGradeScale(),
      repo.loadEnrolments(classId),
    ]);
    if (!current()) return;

    const failed =
      classRes.error || levelsRes.error || scaleRes.error || enrolRes.error;
    if (failed) {
      setError(failed.message);
      setLoading(false);
      return;
    }

    setInfo(toClassInfo(classRes.data!));

    setLevels(toLevels(levelsRes.data));
    setScale(scaleRes.data ?? []);

    const students = studentsOf(enrolRes.data);
    const ids = students.map((s) => s.id);

    const progRes = ids.length
      ? await repo.loadProgress(ids)
      : { data: [], error: null };
    if (!current()) return;

    if (progRes.error) {
      setError(progRes.error.message);
      setLoading(false);
      return;
    }

    setRoster(toRoster(students, progRes.data));
    setLoadedFor(classId);
    setLoading(false);
  }, [classId]);

  useEffect(() => {
    load();
  }, [load]);

  const progress = roundProgress(groupRosterByLevel(roster, levels, scale, since));
  const pct = percentGraded(progress.gradedSkills, progress.totalSkills);

  return { since, setSince, info, roster, levels, scale, loading, error, load, progress, pct, gradeWrites, classId, loadedFor };
}

export type AssessClassState = ReturnType<typeof useAssessClass>;
