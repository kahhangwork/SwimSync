import { useEffect, useState } from "react";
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
import { useGuardedLoad } from "@/components/useGuardedLoad";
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

  const load = useGuardedLoad(async (isStale, outcome?: string) => {
    const prefix = outcome ? outcome + " " : "";
    setLoading(true);
    setError(null);

    const [classRes, levelsRes, scaleRes, enrolRes] = await Promise.all([
      repo.loadClass(classId),
      repo.loadLevels(),
      repo.loadGradeScale(),
      repo.loadEnrolments(classId),
    ]);
    if (isStale()) return;

    const failed =
      classRes.error || levelsRes.error || scaleRes.error || enrolRes.error;
    if (failed) {
      setInfo(null);
      setLoadedFor(null);
      setRoster([]);
      setError(prefix + (failed.message || "Class unavailable."));
      setLoading(false);
      return;
    }

    const students = studentsOf(enrolRes.data);
    const ids = students.map((s) => s.id);

    const progRes = ids.length
      ? await repo.loadProgress(ids)
      : { data: [], error: null };
    if (isStale()) return;

    if (progRes.error) {
      setInfo(null);
      setLoadedFor(null);
      setRoster([]);
      setError(prefix + (progRes.error.message || "Grades unavailable."));
      setLoading(false);
      return;
    }

    setInfo(toClassInfo(classRes.data!));

    setLevels(toLevels(levelsRes.data));
    setScale(scaleRes.data ?? []);

    setRoster(toRoster(students, progRes.data));
    setLoadedFor(classId);
    setLoading(false);
  });

  useEffect(() => {
    void load();
  }, [classId]);

  const visibleRoster = loadedFor === classId ? roster : [];
  const progress = roundProgress(groupRosterByLevel(visibleRoster, levels, scale, since));
  const pct = percentGraded(progress.gradedSkills, progress.totalSkills);

  return { since, setSince, info: loadedFor === classId ? info : null, roster: visibleRoster, levels, scale, loading, error, load, progress, pct, gradeWrites, classId, loadedFor };
}

export type AssessClassState = ReturnType<typeof useAssessClass>;
