
import { expectedLessonDates, type DayOfWeek } from "@/lib/lessonDates";
import { addDays } from "@/lib/scheduleWeek";

export const UPCOMING_HORIZON_DAYS = 28;

export type UpcomingEnrolment = {
  class_id: string;
  day_of_week: DayOfWeek;
  class_title: string;
  time_label: string;
};

export type UpcomingExplicit = {
  class_id: string;
  class_title: string;
  session_date: string;
  time_label: string;
  reason?: string | null;
};

export type UpcomingKind = "class" | "makeup" | "extra" | "cancelled";

export type UpcomingLesson = {
  key: string;
  class_id: string;
  class_title: string;
  session_date: string;
  time_label: string;
  kind: UpcomingKind;
  reason: string | null;
};

export function computeUpcomingLessons(
  enrolments: UpcomingEnrolment[],
  today: string,
  holidays: ReadonlySet<string>,
  makeups: readonly UpcomingExplicit[] = [],
  extras: readonly UpcomingExplicit[] = [],
  cancelled: readonly UpcomingExplicit[] = [],
): UpcomingLesson[] {
  const horizon = addDays(today, UPCOMING_HORIZON_DAYS);
  const out: UpcomingLesson[] = [];
  const seen = new Set<string>();

  const pushExplicit = (rows: readonly UpcomingExplicit[], kind: UpcomingKind) => {
    for (const r of rows) {
      if (r.session_date < today || r.session_date > horizon) continue;
      const key = `${r.class_id}:${r.session_date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        class_id: r.class_id,
        class_title: r.class_title,
        session_date: r.session_date,
        time_label: r.time_label,
        kind,
        reason: kind === "cancelled" ? (r.reason ?? null) : null,
      });
    }
  };
  pushExplicit(cancelled, "cancelled");
  pushExplicit(makeups, "makeup");
  pushExplicit(extras, "extra");

  for (const enr of enrolments) {
    for (const date of expectedLessonDates(enr.day_of_week, today, horizon)) {
      if (holidays.has(date)) continue;
      const key = `${enr.class_id}:${date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        class_id: enr.class_id,
        class_title: enr.class_title,
        session_date: date,
        time_label: enr.time_label,
        kind: "class",
        reason: null,
      });
    }
  }
  return out.sort((a, b) => a.session_date.localeCompare(b.session_date));
}
