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
  fetchNotices,
  fetchHolidays,
} from "../dao/schedule.repo";
import { ROW_LIMIT } from "../constants";
import type { BookingRow, NoticeRow, ScheduleClassRow, WindowSessionRow } from "../dao/schedule.repo";
import { fetchMarkableFloor, fetchCoveredOutSessions } from "../dao/schedule.rpc";
import type { WeekLesson, BacklogItem, CoachChild } from "../types";
import {
  coveredClassIdsOf,
  shadowClassIdsOf,
  coachClassesOf,
  sessionIndex,
  bookedIndex,
  childNames,
  childrenOf,
  noticesByLesson,
  isTruncated,
  makeupsOf,
} from "./scheduleIndex";
import { buildSchedule, applyCoveredOut } from "./scheduleRows";

const NO_ROWS = "PGRST116";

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
  const setLessonsToMark = useAppStore((s) => s.setLessonsToMark);

  const [needsMarking, setNeedsMarking] = useState<BacklogItem[]>([]);
  const [weekLessons, setWeekLessons] = useState<WeekLesson[]>([]);
  const [floor, setFloor] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notLoaded, setNotLoaded] = useState<string[]>([]);
  const [children, setChildren] = useState<CoachChild[]>([]);
  const [holidays, setHolidays] = useState<Map<string, string>>(new Map());

  const loadToken = useRef(0);

  const loadData = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);
    const giveUp = () => {
      setFailed(true);
      setLoading(false);
    };

    const [{ data: coach, error: coachError }, markableFloor] = await Promise.all([
      fetchCoach(session),
      fetchMarkableFloor(),
    ]);
    if (!current()) return;
    setFloor(markableFloor);

    if (coachError && coachError.code !== NO_ROWS) return giveUp();
    if (!coach) {
      setFailed(false);
      setNotLoaded([]);
      setChildren([]);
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
    if (classesRes.error || rosterRes.error) return giveUp();

    const ownedClasses = classesRes.data ?? [];
    const ownedClassIds = new Set(ownedClasses.map((c) => c.id as string));
    const assignments = parseAssignments(rosterRes.data);
    const assignmentByLesson = assignmentsByLesson(assignments);
    const rosteredDates = rosteredDatesByClass(assignments);

    const coveredClassIds = coveredClassIdsOf(rosteredDates, ownedClassIds);
    const coveredRes =
      coveredClassIds.length > 0
        ? await fetchCoveredClasses(coveredClassIds)
        : { data: [] as ScheduleClassRow[], error: null };
    if (!current()) return;

    const { data: shadowRows, error: shadowError } = await fetchShadowAssignments(coach, todayDate);
    if (!current()) return;

    const shadowClassIds = shadowClassIdsOf(shadowRows, ownedClassIds, coveredClassIds);

    const shadowRes =
      shadowClassIds.length > 0
        ? await fetchShadowedClasses(shadowClassIds)
        : { data: [] as ScheduleClassRow[], error: null };
    if (!current()) return;
    if (coveredRes.error || shadowError || shadowRes.error) return giveUp();

    const shadowedClassIds = new Set((shadowRows ?? []).map((r) => r.class_id));

    const coachClasses = coachClassesOf(ownedClasses, coveredRes, shadowRes, shadowedClassIds);
    const classIds = coachClasses.map((c) => c.cls.id as string);

    const sessionsRes = classIds.length > 0
      ? await fetchWindowSessions(classIds, rangeStart, rangeEnd)
      : { data: [] as WindowSessionRow[], error: null };
    const windowSessions = sessionsRes.data ?? [];

    const { sessionByClassDate, sessionDatesByClass } = sessionIndex(windowSessions);

    const [bookingsRes, makeupsRes, noticesRes, holidaysRes] = await Promise.all([
      classIds.length > 0
        ? fetchTrialBookings(classIds, rangeStart, rangeEnd)
        : Promise.resolve({ data: [] as BookingRow[], error: null }),
      classIds.length > 0
        ? fetchMakeupBookings(classIds, rangeStart, rangeEnd)
        : Promise.resolve({ data: [] as BookingRow[], error: null }),
      classIds.length > 0
        ? fetchNotices(classIds, rangeStart, rangeEnd)
        : Promise.resolve({ data: [] as NoticeRow[], error: null }),
      fetchHolidays(coach, weekStart, weekEnd),
    ]);
    const bookingRows = bookingsRes.data ?? [];
    const makeupRows = makeupsRes.data ?? [];

    if (!current()) return;
    if (sessionsRes.error || bookingsRes.error || makeupsRes.error) return giveUp();
    setTruncated(
      isTruncated({ windowSessions, bookingRows, makeupRows, rosterRes })
    );

    const bookedByClassDate = bookedIndex(bookingRows, makeupRows);

    const { lessons, backlogItems, probeIds } = buildSchedule({
      coachClasses,
      sessionByClassDate,
      sessionDatesByClass,
      bookedByClassDate,
      names: childNames(coachClasses, [...bookingRows, ...makeupRows]),
      notices: noticesByLesson(noticesRes.data ?? []),
      makeups: makeupsOf(makeupRows),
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
    setLessonsToMark(ownBacklog.filter((b) => b.date < todayDate).length);
    setChildren(childrenOf(coachClasses));
    setHolidays(new Map((holidaysRes.data ?? []).map((h) => [h.holiday_date, h.name])));

    setNotLoaded([
      ...(noticesRes.error || (noticesRes.data ?? []).length >= ROW_LIMIT ? ["Messages from parents"] : []),
      ...(holidaysRes.error ? ["Public holidays"] : []),
    ]);
    setFailed(false);
    setLoading(false);
  }, [session, todayDate, weekOffset, setLessonsToMark]);

  return {
    session,
    needsMarking,
    weekLessons,
    floor,
    truncated,
    loading,
    failed,
    notLoaded,
    children,
    holidays,
    loadData,
  };
}
