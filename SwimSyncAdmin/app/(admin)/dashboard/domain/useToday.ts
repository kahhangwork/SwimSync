import { useEffect, useState } from "react";
import { buildCalendarLessons, rangeForView } from "@/lib/calendarLessons";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { countOverview, loadCalendarData } from "../dao/dashboard.repo";
import type { Overview, TodayLesson } from "../types";
import { lessonsRunning, todayLessons } from "./todayLessons";
import type { DashboardAccess } from "./useDashboardAccess";

type Today = { status: "loading" } | { status: "failed" } | { status: "ready"; shown: TodayLesson[]; more: number };

const OVERVIEW: readonly [string, string][] = [
  ["Active students", "/students"],
  ["Active families", "/parents"],
  ["Active classes", "/classes"],
  ["Active coaches", "/coaches"],
  ["Locations", "/locations"],
];

export function useToday({ tenantId }: DashboardAccess, tick: number) {
  const [today, setToday] = useState<Today>({ status: "loading" });
  const [week, setWeek] = useState<number | null>(null);
  const [counts, setCounts] = useState<(number | null)[]>(OVERVIEW.map(() => null));
  const date = todayInSg();

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    const range = rangeForView("week", date);
    void loadCalendarData(range).then((res) => {
      if (stale) return;
      if (!res.ok) return setToday({ status: "failed" });
      const nowMinutes = nowMinutesInSg();
      const lessons = buildCalendarLessons({ range, today: date, nowMinutes, ...res.data });
      setToday({ status: "ready", ...todayLessons(lessons, date, nowMinutes) });
      setWeek(lessonsRunning(lessons));
    });
    void countOverview().then((results) => {
      if (!stale) setCounts(results.map((r) => (r.error ? null : r.count)));
    });
    return () => {
      stale = true;
    };
  }, [tenantId, date, tick]);

  const overview: Overview = OVERVIEW.map(([label, href], i) => ({ label, href, value: counts[i] }));
  overview.splice(3, 0, { label: "Lessons this week", href: "/calendar?view=week", value: week });

  return {
    today,
    overview,
    dateLabel: `${formatSgDate(date, { weekday: "short" })} ${formatSgDate(date, { day: "numeric", month: "short" })}`,
  };
}

export type TodayState = ReturnType<typeof useToday>;
