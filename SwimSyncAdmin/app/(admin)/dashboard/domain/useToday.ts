import { useEffect, useState } from "react";
import { addDays, buildCalendarLessons, type DateRange } from "@/lib/calendarLessons";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { longDay } from "@/lib/longDay";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { loadCalendarData } from "../dao/dashboard.repo";
import type { NextLessons, TodayBoard } from "../types";
import { dayCount, nextLessons, todayBoard } from "./todayLessons";
import type { DashboardAccess } from "./useDashboardAccess";

export const dayLabel = (date: string) =>
  `${formatSgDate(date, { weekday: "short" })} ${formatSgDate(date, { day: "numeric", month: "short" })}`;

type Ready = { status: "ready"; count: NextLessons; next: NextLessons | null } & TodayBoard;
type Today = { status: "loading" } | { status: "failed" } | Ready;

const LOOK_AHEAD_DAYS = 14;

async function readLessons(range: DateRange, today: string, nowMinutes: number) {
  const res = await loadCalendarData(range);
  return res.ok ? buildCalendarLessons({ range, today, nowMinutes, ...res.data }) : null;
}

async function readToday(date: string): Promise<Today> {
  const nowMinutes = nowMinutesInSg();
  const lessons = await readLessons({ from: date, to: date }, date, nowMinutes);
  if (!lessons) return { status: "failed" };
  const ahead = lessons.length
    ? null
    : await readLessons({ from: addDays(date, 1), to: addDays(date, LOOK_AHEAD_DAYS) }, date, nowMinutes);
  return {
    status: "ready",
    count: dayCount(lessons, date),
    next: ahead && nextLessons(ahead, date),
    ...todayBoard(lessons, date, nowMinutes),
  };
}

export function useToday({ tenantId }: DashboardAccess, tick: number) {
  const [today, setToday] = useState<Today>({ status: "loading" });
  const date = todayInSg();

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void readToday(date).then((next) => {
      if (!stale) setToday(next);
    });
    return () => {
      stale = true;
    };
  }, [tenantId, date, tick]);

  return { today, dateLabel: longDay(date) };
}

export type TodayState = ReturnType<typeof useToday>;
