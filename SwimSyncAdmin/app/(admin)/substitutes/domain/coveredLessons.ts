import { termsCoachOn } from "@/lib/lessonAttribution";
import { dayOfWeekOf } from "@/lib/lessonDates";
import type { CoachTermRow, CoveredSessionRow } from "../dao/substitutes.repo";

export type CoveredLesson = {
  id: string;
  class_id: string;
  class_title: string;
  class_colour: string | null;
  session_date: string;
  off_pattern: boolean;
  class_coach: string;
  coach: string;
};

export function coveredLessons(
  sessions: readonly CoveredSessionRow[],
  terms: readonly CoachTermRow[],
  coachNames: ReadonlyMap<string, string>
): CoveredLesson[] {
  const nameOf = (id: string) => coachNames.get(id) ?? "Unknown coach";
  return sessions.flatMap(({ id, class_id, session_date, cancelled_at, classes, session_coaches: { coach_id } }) => {
    const classCoachId = termsCoachOn(terms, class_id, session_date);
    if (cancelled_at !== null || coach_id === classCoachId) return [];
    return [{
      id,
      class_id,
      class_title: classes.title,
      class_colour: classes.colour,
      session_date,
      off_pattern: dayOfWeekOf(session_date) !== classes.day_of_week,
      class_coach: classCoachId ? nameOf(classCoachId) : "—",
      coach: nameOf(coach_id),
    }];
  });
}
