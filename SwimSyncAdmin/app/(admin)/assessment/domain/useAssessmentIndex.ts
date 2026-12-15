import { useCallback, useEffect, useState } from "react";
import { todayInSg, dayOfWeekOf, type DayOfWeek } from "@/lib/lessonDates";
import type { GradeLevel } from "@/lib/assessment";
import * as repo from "../dao/assessment.repo";
import { buildClassRows, studentIdsOf, toLevels } from "./assessmentRows";
import type { ClassRow } from "../types";

export function useAssessmentIndex() {
  const [since, setSince] = useState<string>(() => todayInSg());
  const [rows, setRows] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [levelsRes, scaleRes, classesRes] = await Promise.all([
      repo.loadLevels(),
      repo.loadGradeScale(),
      repo.loadActiveClasses(),
    ]);

    const failed = levelsRes.error || scaleRes.error || classesRes.error;
    if (failed) {
      setError(failed.message);
      setRows([]);
      setLoading(false);
      return;
    }

    const levels = toLevels(levelsRes.data);
    const scale: GradeLevel[] = scaleRes.data ?? [];
    const classes = classesRes.data ?? [];

    const classIds = classes.map((c) => c.id);
    const enrolRes = classIds.length
      ? await repo.loadEnrolments(classIds)
      : { data: [], error: null };

    if (enrolRes.error) {
      setError(enrolRes.error.message);
      setRows([]);
      setLoading(false);
      return;
    }

    const studentIds = studentIdsOf(enrolRes.data);
    const progRes = studentIds.length
      ? await repo.loadProgress(studentIds)
      : { data: [], error: null };

    if (progRes.error) {
      setError(progRes.error.message);
      setRows([]);
      setLoading(false);
      return;
    }

    const today = dayOfWeekOf(todayInSg());

    setRows(buildClassRows(classes, enrolRes.data, progRes.data, levels, scale, since, today));
    setLoading(false);
  }, [since]);

  useEffect(() => {
    load();
  }, [load]);

  const today = dayOfWeekOf(todayInSg()) as DayOfWeek | null;
  const outstanding = rows.filter((r) => r.assessed < r.total).length;

  return { since, setSince, rows, loading, error, today, outstanding };
}

export type AssessmentIndexState = ReturnType<typeof useAssessmentIndex>;
