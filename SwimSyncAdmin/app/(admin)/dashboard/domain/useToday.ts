import { useEffect, useState } from "react";
import { buildCalendarLessons, rangeForView } from "@/lib/calendarLessons";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { loadCalendarData } from "../dao/dashboard.repo";
import type { TodayBoard } from "../types";
import { todayBoard } from "./todayLessons";
import type { DashboardAccess } from "./useDashboardAccess";

type Today = { status: "loading" } | { status: "failed" } | ({ status: "ready" } & TodayBoard);

export function useToday({ tenantId }: DashboardAccess, tick: number) {
  const [today, setToday] = useState<Today>({ status: "loading" });
  const date = todayInSg();

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    const range = rangeForView("day", date);
    void loadCalendarData(range).then((res) => {
      if (stale) return;
      if (!res.ok) return setToday({ status: "failed" });
      const nowMinutes = nowMinutesInSg();
      const lessons = buildCalendarLessons({ range, today: date, nowMinutes, ...res.data });
      setToday({ status: "ready", ...todayBoard(lessons, date, nowMinutes) });
    });
    return () => {
      stale = true;
    };
  }, [tenantId, date, tick]);

  return {
    today,
    dateLabel: `${formatSgDate(date, { weekday: "short" })} ${formatSgDate(date, { day: "numeric", month: "short" })}`,
  };
}

export type TodayState = ReturnType<typeof useToday>;
