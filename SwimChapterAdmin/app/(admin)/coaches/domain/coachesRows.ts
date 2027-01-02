
import type { CoachRow } from "../types";
import type { OverrideSession } from "./coachDisableImpact";
import type { SessionCoachRow } from "../dao/coaches.repo";
import { hasImpactId, isLessonDate } from "../impactFields";

export function toOverrideSessions(scData: SessionCoachRow[], today: string): OverrideSession[] {
  return (scData ?? [])
    .map((r) => {
      const embed = r.lesson_sessions;
      const ls = Array.isArray(embed) ? (embed.length === 1 ? embed[0] : null) : embed;
      if (!ls || !hasImpactId(ls.id) || !hasImpactId(ls.class_id) || !isLessonDate(ls.session_date)) {
        throw new Error("Lesson details are missing.");
      }
      const cls = Array.isArray(ls.classes) ? ls.classes[0] : ls.classes;
      return {
        id: ls.id,
        class_id: ls.class_id,
        title: cls?.title ?? "—",
        session_date: ls.session_date,
      };
    })
    .filter((s) => s.session_date <= today);
}

export function replacementOptions(
  coaches: CoachRow[],
  disableId: string | undefined
): CoachRow[] {
  return coaches.filter((c) => c.id !== disableId && !c.disabled_at);
}
