import React, { useState, useCallback, useRef } from "react";
import {
  todayInSg,
  backlogWindowStart,
  type DayOfWeek,
} from "@/lib/lessonDates";
import { type EnrolmentSpan } from "@/lib/attendanceCompleteness";
import type { Student, Session, ClassInfo, Guest, Extra } from "@/features/roster/types";
import {
  toClassInfo,
  toActiveStudents,
  toUpcomingExtras,
  toEnrolmentSpans,
  upcomingBookings,
  guestIdsOf,
  nameByIdOf,
  namedGuests,
  bookedByDateOf,
  buildSessions,
  duplicateNameKeys,
} from "@/features/roster/domain/rosterRows";
import {
  loadClass,
  loadPastSessions,
  loadUpcomingExtras,
  loadTrialBookings,
  loadMakeupBookings,
  loadGuestNames,
} from "@/features/roster/dao/roster.repo";
import { fetchMarkableFloor } from "@/features/roster/dao/roster.rpc";

export function useRosterData(id: string) {
  const [classInfo, setClassInfo] = useState<ClassInfo | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [upcomingTrials, setUpcomingTrials] = useState<Guest[]>([]);
  const [upcomingMakeups, setUpcomingMakeups] = useState<Guest[]>([]);
  const [upcomingExtras, setUpcomingExtras] = useState<Extra[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [markTarget, setMarkTarget] = useState<{ date: string } | null>(null);
  const [windowStart, setWindowStart] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const duplicateNames = React.useMemo(() => duplicateNameKeys(students), [students]);

  const todayDate = todayInSg();

  const loadToken = useRef(0);

  const loadData = useCallback(async () => {
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);

    const { data: cls } = await loadClass(id);
    if (!current()) return;

    if (!cls) {
      setLoading(false);
      return;
    }

    setClassInfo(toClassInfo(cls));

    const activeStudents: Student[] = toActiveStudents(cls);

    setStudents(activeStudents);

    const markableFloorPromise = fetchMarkableFloor();

    const { data: sessionData } = await loadPastSessions(id, todayDate);

    const { data: extraData } = await loadUpcomingExtras(id, todayDate);
    if (!current()) return;

    setUpcomingExtras(toUpcomingExtras(extraData));

    const enrolmentSpans: EnrolmentSpan[] = toEnrolmentSpans(cls);

    const markableFloor = await markableFloorPromise;
    const winStart = backlogWindowStart(todayDate, null, markableFloor);

    const [{ data: bookingRows }, { data: makeupBookingRows }] =
      await Promise.all([
        loadTrialBookings(id, winStart),
        loadMakeupBookings(id, winStart),
      ]);
    if (!current()) return;

    const today = todayInSg();
    const upcoming = upcomingBookings(bookingRows, today);
    const upcomingMk = upcomingBookings(makeupBookingRows, today);
    const guestIds = guestIdsOf(upcoming, upcomingMk);
    if (guestIds.length > 0) {
      const { data: guestRows } = await loadGuestNames(guestIds);
      if (!current()) return;
      const nameById = nameByIdOf(guestRows);
      setUpcomingTrials(namedGuests(upcoming, nameById, "A trial student"));
      setUpcomingMakeups(namedGuests(upcomingMk, nameById, "A make-up student"));
    } else {
      setUpcomingTrials([]);
      setUpcomingMakeups([]);
    }

    const bookedByDate = bookedByDateOf(bookingRows, makeupBookingRows);

    const { rows, target } = buildSessions({
      sessionData,
      enrolmentSpans,
      bookedByDate,
      dayOfWeek: cls.day_of_week as DayOfWeek,
      winStart,
      todayDate,
    });

    setMarkTarget(target);
    setWindowStart(winStart);

    setSessions(rows);
    setLoading(false);
  }, [id, todayDate]);

  return {
    classInfo,
    students,
    upcomingTrials,
    upcomingMakeups,
    upcomingExtras,
    sessions,
    markTarget,
    windowStart,
    loading,
    duplicateNames,
    todayDate,
    loadData,
  };
}
