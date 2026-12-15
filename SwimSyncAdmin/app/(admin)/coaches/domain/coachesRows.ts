
import type { CoachRow } from "../types";
import type { OverrideSession } from "./coachDisableImpact";
import type { CoachSelectRow, SessionCoachRow } from "../dao/coaches.repo";

export function toCoachRows(data: CoachSelectRow[]): CoachRow[] {
  return (data ?? []).map((c) => ({
    id: c.id,
    profile_id: c.profile_id,
    full_name: c.profiles?.full_name ?? "—",
    email: c.profiles?.email ?? "—",
    phone: c.profiles?.phone ?? null,
    class_titles: (c.classes ?? [])
      .filter((cls) => cls.is_active)
      .map((cls) => cls.title),
    disabled_at: c.disabled_at ?? null,
  }));
}

export function toOverrideSessions(scData: SessionCoachRow[], today: string): OverrideSession[] {
  return (scData ?? [])
    .map((r) => {
      const ls = Array.isArray(r.lesson_sessions)
        ? r.lesson_sessions[0]
        : r.lesson_sessions;
      if (!ls) return null;
      const cls = Array.isArray(ls.classes) ? ls.classes[0] : ls.classes;
      return {
        id: ls.id,
        class_id: ls.class_id,
        title: cls?.title ?? "—",
        session_date: ls.session_date,
      };
    })
    .filter((s: OverrideSession | null): s is OverrideSession => s !== null)
    .filter((s) => s.session_date <= today);
}

export function replacementOptions(
  coaches: CoachRow[],
  disableId: string | undefined
): CoachRow[] {
  return coaches.filter((c) => c.id !== disableId && !c.disabled_at);
}
