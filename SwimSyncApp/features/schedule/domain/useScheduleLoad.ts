import { useState, useCallback, useRef } from "react";
import { useAppStore } from "@/store/useAppStore";
import { backlogWindowStart } from "@/lib/lessonDates";
import {
  parseAssignments,
  assignmentsByLesson,
  rosteredDatesByClass,
} from "@/lib/coachRoster";
import {
  fetchCoach,
  fetchOwnedClasses,
  fetchRosterRows,
  fetchCoveredClasses,
  fetchShadowAssignments,
  fetchShadowedClasses,
  fetchWindowSessions,
  fetchTrialBookings,
  fetchMakeupBookings,
} from "../dao/schedule.repo";
import type { BookingRow, ScheduleClassRow, WindowSessionRow } from "../dao/schedule.repo";
import { fetchMarkableFloor, fetchCoveredOutSessions } from "../dao/schedule.rpc";
import type { WeekLesson, BacklogItem } from "../types";
import {
  coveredClassIdsOf,
  shadowClassIdsOf,
  coachClassesOf,
  sessionIndex,
  bookedIndex,
  isTruncated,
} from "./scheduleIndex";
import { buildSchedule, applyCoveredOut } from "./scheduleRows";

export function useScheduleLoad({
  weekOffset,
  todayDate,
  nowMins,
  weekStart,
  weekEnd,
}: {
  weekOffset: number;
  todayDate: string;
  nowMins: number;
  weekStart: string;
  weekEnd: string;
}) {
  const session = useAppStore((s) => s.session);

  const [needsMarking, setNeedsMarking] = useState<BacklogItem[]>([]);
  const [weekLessons, setWeekLessons] = useState<WeekLesson[]>([]);
  const [floor, setFloor] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadToken = useRef(0);

  const loadData = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);

    const [{ data: coach }, markableFloor] = await Promise.all([
      fetchCoach(session),
      fetchMarkableFloor(),
    ]);
    if (!current()) return;
    setFloor(markableFloor);

    if (!coach) {
      setNeedsMarking([]);
      setWeekLessons([]);
      setTruncated(false);
      setLoading(false);
      return;
    }

    const backlogFrom = backlogWindowStart(todayDate, null, markableFloor);
    const rangeStart = backlogFrom < weekStart ? backlogFrom : weekStart;
    const rangeEnd = todayDate > weekEnd ? todayDate : weekEnd;

    const [classesRes, rosterRes] = await Promise.all([
      fetchOwnedClasses(coach),
      fetchRosterRows(coach, rangeStart, rangeEnd),
    ]);
    if (!current()) return;

    const ownedClasses = classesRes.data ?? [];
    const ownedClassIds = new Set(ownedClasses.map((c) => c.id as string));
    const assignments = parseAssignments(rosterRes.data);
    const assignmentByLesson = assignmentsByLesson(assignments);
    const rosteredDates = rosteredDatesByClass(assignments);

    const coveredClassIds = coveredClassIdsOf(rosteredDates, ownedClassIds);
    const coveredRes =
      coveredClassIds.length > 0
        ? await fetchCoveredClasses(coveredClassIds)
        : { data: [] as ScheduleClassRow[] };
    if (!current()) return;

    const { data: shadowRows } = await fetchShadowAssignments(coach, todayDate);
    if (!current()) return;

    const shadowClassIds = shadowClassIdsOf(shadowRows, ownedClassIds, coveredClassIds);

    const shadowRes =
      shadowClassIds.length > 0
        ? await fetchShadowedClasses(shadowClassIds)
        : { data: [] as ScheduleClassRow[] };
    if (!current()) return;

    const shadowedClassIds = new Set(shadowClassIds);

    const coachClasses = coachClassesOf(ownedClasses, coveredRes, shadowRes, shadowedClassIds);
    const classIds = coachClasses.map((c) => c.cls.id as string);

    const sessionsRes = classIds.length > 0
      ? await fetchWindowSessions(classIds, rangeStart, rangeEnd)
      : { data: [] as WindowSessionRow[] };
    const windowSessions = sessionsRes.data ?? [];

    const { sessionByClassDate, sessionDatesByClass } = sessionIndex(windowSessions);

    const [bookingsRes, makeupsRes] = await Promise.all([
      classIds.length > 0
        ? fetchTrialBookings(classIds, rangeStart, rangeEnd)
        : Promise.resolve({ data: [] as BookingRow[] }),
      classIds.length > 0
        ? fetchMakeupBookings(classIds, rangeStart, rangeEnd)
        : Promise.resolve({ data: [] as BookingRow[] }),
    ]);
    const bookingRows = bookingsRes.data ?? [];
    const makeupRows = makeupsRes.data ?? [];

    if (!current()) return;
    setTruncated(
      isTruncated({ windowSessions, bookingRows, makeupRows, rosterRes })
    );

    const bookedByClassDate = bookedIndex(bookingRows, makeupRows);

    const { lessons, backlogItems, probeIds } = buildSchedule({
      coachClasses,
      sessionByClassDate,
      sessionDatesByClass,
      bookedByClassDate,
      rosteredDates,
      assignmentByLesson,
      weekStart,
      weekEnd,
      backlogFrom,
      todayDate,
      nowMins,
    });

    const coveredOut = await fetchCoveredOutSessions(probeIds);
    if (!current()) return;

    const { ownBacklog, weekCards } = applyCoveredOut(backlogItems, lessons, coveredOut);
    setNeedsMarking(ownBacklog);
    setWeekLessons(weekCards);

    setLoading(false);
  }, [session, todayDate, weekOffset]);

  return {
    session,
    needsMarking,
    weekLessons,
    floor,
    truncated,
    loading,
    loadData,
  };
}
