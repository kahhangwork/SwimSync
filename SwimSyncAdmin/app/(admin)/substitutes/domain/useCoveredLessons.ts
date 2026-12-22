import { useEffect, useMemo, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { monthBounds } from "@/lib/lessonDates";
import { loadCoachTerms, loadCoveredSessions, type CoachTermRow, type CoveredSessionRow } from "../dao/substitutes.repo";
import { coveredLessons } from "./coveredLessons";
import type { Coach } from "./substituteRows";

type Reply = { month: string; sessions: CoveredSessionRow[]; terms: CoachTermRow[]; error: string | null };

export function useCoveredLessons(shown: boolean, month: string, coaches: Coach[]) {
  const [reply, setReply] = useState<Reply | null>(null);

  const reload = useGuardedLoad(async (isStale) => {
    setReply(null);
    const { start, end } = monthBounds(month);
    if (!shown || !start) return;
    const [sessions, terms] = await Promise.all([loadCoveredSessions(start, end), loadCoachTerms()]);
    if (isStale()) return;
    setReply({ month, sessions: sessions.data ?? [], terms: terms.data ?? [], error: sessions.error ?? terms.error });
  });

  useEffect(() => {
    void reload();
  }, [shown, month, reload]);

  const current = shown && reply?.month === month ? reply : null;
  const lessons = useMemo(
    () => current && !current.error
      ? coveredLessons(current.sessions, current.terms, new Map(coaches.map((c) => [c.id, c.name])))
      : [],
    [current, coaches]
  );

  return { lessons, loading: !current, error: current?.error ?? null, reload };
}
