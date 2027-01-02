import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { markableWindowStart } from "@/lib/attendanceWindow";
import { buildCalendarLessons } from "@/lib/calendarLessons";
import { todayInSg } from "@/lib/lessonDates";
import { can } from "@/lib/permissions";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { fetchMarkableFloor, loadCalendarData } from "../dao/monthLessons.repo";
import { countMarking, markingRange, type MarkingCount } from "./monthMarking";

export type Marking = MarkingCount | "loading" | "failed" | "too-old" | "hidden";

async function read(month: string, today: string): Promise<Marking> {
  try {
    const floor = await fetchMarkableFloor();
    const range = markingRange(month, markableWindowStart(today, floor), today);
    if (!range) return floor ? "too-old" : "failed";
    const loaded = await loadCalendarData(range);
    if (!loaded.ok) return "failed";
    return countMarking(buildCalendarLessons({ range, today, nowMinutes: nowMinutesInSg(), ...loaded.data }));
  } catch {
    return "failed";
  }
}

export function useMonthMarking(month: string, busy: boolean): Marking {
  const today = todayInSg();
  const key = `${month} ${today}`;
  const allowed = can(usePermissions().perms, "operations", "view");
  const [loaded, setLoaded] = useState<{ key: string; marking: Marking }>();
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    const back = () => setReturns((n) => n + 1);
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, []);
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    void read(month, today).then((marking) => { if (live) setLoaded({ key: `${month} ${today}`, marking }); });
    return () => { live = false; };
  }, [month, today, allowed, busy, returns]);
  if (!allowed) return "hidden";
  return loaded?.key === key ? loaded.marking : "loading";
}
