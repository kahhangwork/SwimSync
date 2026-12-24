import { useCallback, useRef, useState } from "react";
import { backlogWindowStart, dayOfWeekOf, formatSgStamp } from "@/lib/lessonDates";
import { addDays, selectableWeekOffsets } from "@/lib/scheduleWeek";
import type { CoachChild } from "../types";
import { useScheduleLoad } from "./useScheduleLoad";
import { useWeek } from "./useWeek";

export function childrenMatching(children: CoachChild[], query: string): CoachChild[] {
  const q = query.trim().toLowerCase();
  return q ? children.filter((c) => c.name.toLowerCase().includes(q)) : children;
}

export function useCoachWeek() {
  const week = useWeek();
  const { todayDate, weekStart, weekOffset, setWeekOffset, label } = week;
  const load = useScheduleLoad(week);
  const [day, setDay] = useState(() => {
    const at = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).indexOf(todayDate);
    return at < 0 ? 0 : at;
  });
  const [ready, setReady] = useState(false);
  const turn = useRef(0);
  const { loadData } = load;

  const onFocus = useCallback(async () => {
    const mine = ++turn.current;
    await loadData();
    if (mine !== turn.current) return;
    setReady(true);
  }, [loadData]);

  const bounds = selectableWeekOffsets(todayDate, backlogWindowStart(todayDate, null, load.floor));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return {
      date,
      word: (dayOfWeekOf(date) ?? "").slice(0, 3).replace(/^./, (c) => c.toUpperCase()),
      number: String(Number(date.slice(8, 10))),
      lessons: load.weekLessons.filter((l) => l.date === date).length,
    };
  });
  const chosen = days[day].date;
  const short = (d: string) => formatSgStamp(d, { day: "numeric", month: "short" });

  return {
    today: todayDate,
    nowMins: week.nowMins,
    title: label || `${short(weekStart)} to ${short(week.weekEnd)}`,
    days,
    day,
    setDay,
    lessons: load.weekLessons
      .filter((l) => l.date === chosen)
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title)),
    holiday: load.holidays.get(chosen) ?? null,
    children: load.children,
    canGoBack: weekOffset > bounds.min,
    canGoOn: weekOffset < bounds.max,
    move: (by: number) => setWeekOffset(weekOffset + by),
    ready,
    loading: load.loading,
    failed: load.failed,
    notLoaded: load.notLoaded,
    truncated: load.truncated,
    onFocus,
  };
}

export type CoachWeek = ReturnType<typeof useCoachWeek>;
