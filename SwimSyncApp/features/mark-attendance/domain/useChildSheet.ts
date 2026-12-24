import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { summariseSkillProgress } from "@/lib/skillProgress";
import {
  fetchChild,
  fetchChildClasses,
  fetchGradeScale,
  fetchLastMarks,
  fetchSkillProgress,
} from "../dao/children.repo";
import { fromDBStatus } from "./attendanceStatus";
import { MARK_LABEL, markOf } from "./marks";
import { ageLine, detailOf } from "./useChildDetails";
import { formatTime } from "./scheduleFormat";

export type ChildSheetData = {
  name: string;
  about: string;
  notes: string | null;
  classes: { title: string; when: string }[];
  lastLessons: string | null;
  level: string | null;
  levelNote: string | null;
  skills: { id: string; label: string; done: boolean; grade: string | null }[];
};

const dayWord = (day: string) => day.charAt(0).toUpperCase() + day.slice(1, 3);

function lastLine(newestFirst: string[]): string | null {
  const statuses = [...newestFirst].reverse();
  if (statuses.length === 0) return null;
  const line = statuses.map((s) => s.toLowerCase()).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

export function useChildSheet(id: string) {
  const [child, setChild] = useState<ChildSheetData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setChild(null);
    setFailed(false);
    void (async () => {
      const [{ data: row }, classesRes, lastRes, progressRes] = await Promise.all([
        fetchChild(id),
        fetchChildClasses(id),
        fetchLastMarks(id, todayInSg()),
        fetchSkillProgress(id),
      ]);
      if (!alive) return;
      if (!row || classesRes.error || lastRes.error || progressRes.error) {
        setFailed(true);
        return;
      }
      const { data: scale, error: scaleError } = await fetchGradeScale(row.tenant_id);
      if (!alive) return;
      if (scaleError) {
        setFailed(true);
        return;
      }
      const detail = detailOf(row);
      const summary = summariseSkillProgress(row.tenant_levels?.tenant_level_skills ?? [], progressRes.data ?? [], scale ?? []);
      setChild({
        name: detail.name,
        about: detail.born ? `${ageLine(detail)}. Born ${detail.born}` : ageLine(detail),
        notes: detail.notes,
        classes: (classesRes.data ?? []).flatMap((c) =>
          c.classes
            ? [{ title: c.classes.title, when: `${dayWord(c.classes.day_of_week)}, ${formatTime(c.classes.start_time)}` }]
            : []
        ),
        lastLessons: lastLine(
          (lastRes.data ?? []).flatMap((l) =>
            l.attendance.map((a) => {
              const mark = markOf(fromDBStatus(a.status));
              return mark && mark !== "ask" ? MARK_LABEL[mark] : "Public holiday";
            })
          )
        ),
        level: detail.level,
        levelNote: row.tenant_levels?.note ?? null,
        skills: summary.skills.map((s) => ({ id: s.id, label: s.label, done: s.done, grade: s.grade?.label ?? null })),
      });
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  return { child, failed };
}
