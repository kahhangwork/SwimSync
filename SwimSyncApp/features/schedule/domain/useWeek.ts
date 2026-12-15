import { useState } from "react";
import { todayInSg, formatSgDate } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { mondayForOffset, weekBounds, weekLabel } from "@/lib/scheduleWeek";

export function useWeek() {
  const [weekOffset, setWeekOffset] = useState(0);

  const todayDate = todayInSg();
  const nowMins = nowMinutesInSg();
  const todayStr = formatSgDate(todayDate, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const selectedMonday = mondayForOffset(todayDate, weekOffset);
  const { start: weekStart, end: weekEnd } = weekBounds(selectedMonday);
  const showsTodaySection = weekOffset === 0;
  const label = weekLabel(selectedMonday, todayDate);

  return {
    weekOffset,
    setWeekOffset,
    todayDate,
    nowMins,
    todayStr,
    weekStart,
    weekEnd,
    showsTodaySection,
    label,
  };
}
