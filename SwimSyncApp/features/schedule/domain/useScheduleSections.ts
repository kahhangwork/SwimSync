import React, { useState } from "react";
import { router } from "expo-router";
import { backlogWindowStart } from "@/lib/lessonDates";
import { selectableWeekOffsets } from "@/lib/scheduleWeek";
import { bucketWeek } from "@/lib/scheduleBuckets";
import { locationChips } from "@/lib/locationFilter";
import type { WeekLesson, BacklogItem } from "../types";

export function useScheduleSections({
  todayDate,
  showsTodaySection,
  needsMarking,
  weekLessons,
  floor,
}: {
  todayDate: string;
  showsTodaySection: boolean;
  needsMarking: BacklogItem[];
  weekLessons: WeekLesson[];
  floor: string | null;
}) {
  const [locationFilter, setLocationFilter] = useState<string>("");
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const bounds = selectableWeekOffsets(
    todayDate,
    backlogWindowStart(todayDate, null, floor)
  );

  const visibleNeedsMarking = needsMarking.filter(
    (i) => !(showsTodaySection && i.date === todayDate)
  );

  const needsKeys = new Set(
    visibleNeedsMarking.map((i) => `${i.class_id}:${i.date}`)
  );
  const scheduleLocationOpts = React.useMemo(
    () => locationChips(weekLessons.map((l) => ({ id: l.locationId, name: l.location }))),
    [weekLessons]
  );

  const effLocationFilter = scheduleLocationOpts.some((o) => o.id === locationFilter)
    ? locationFilter
    : "";
  const buckets = bucketWeek(
    weekLessons
      .filter((l) => !needsKeys.has(`${l.classId}:${l.date}`))
      .filter((l) => !effLocationFilter || l.locationId === effLocationFilter),
    todayDate
  );
  const todayLessons = showsTodaySection ? buckets.today : [];
  const todayStudents = todayLessons.reduce((s, l) => s + l.students, 0);
  const todayGuests = todayLessons.reduce((s, l) => s + l.guests, 0);

  const toggleDay = (date: string) =>
    setExpandedDays((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  const openAttendance = (l: { classId: string; date: string; sessionId: string | null }) =>
    router.push(
      `/(coach)/classes/${l.classId}/attendance?date=${l.date}&from=schedule`
    );

  return {
    bounds,
    setLocationFilter,
    expandedDays,
    visibleNeedsMarking,
    scheduleLocationOpts,
    effLocationFilter,
    buckets,
    todayLessons,
    todayStudents,
    todayGuests,
    toggleDay,
    openAttendance,
  };
}
