import { useState, useCallback, useRef } from "react";
import { useAppStore } from "@/store/useAppStore";
import { todayInSg } from "@/lib/lessonDates";
import { addDays } from "@/lib/scheduleWeek";
import {
  fetchParentId,
  fetchChildLinks,
  fetchAttendance,
  fetchActiveEnrolments,
  fetchUpcomingHolidays,
  fetchUpcomingMakeups,
  fetchUpcomingExtras,
  fetchUpcomingCancelled,
} from "../dao/parentAttendance.repo";
import type { AttendanceRecord, Child, FilterOption } from "../types";
import type { CancelledLessonRow, ExtraLessonRow } from "../dao/parentAttendance.repo";
import {
  matchesFilter,
  childrenOf,
  recordsOf,
  activeClassesOf,
  hasExpectedLessonOf,
  enrolmentInputsOf,
  makeupInputsOf,
  extraInputsOf,
  cancelledInputsOf,
} from "./attendanceFormat";
import {
  computeUpcomingLessons,
  UPCOMING_HORIZON_DAYS,
  type UpcomingLesson,
} from "./upcomingLessons";

export function useParentAttendance() {
  const session = useAppStore((s) => s.session);
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [filter, setFilter] = useState<FilterOption>("All");
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [hasExpectedLesson, setHasExpectedLesson] = useState(false);
  const [upcoming, setUpcoming] = useState<UpcomingLesson[]>([]);
  const loadIdRef = useRef(0);
  const childrenLoadRef = useRef(0);

  const loadChildren = useCallback(async () => {
    if (!session) return;
    const myLoadId = ++childrenLoadRef.current;
    const fresh = () => myLoadId === childrenLoadRef.current;
    setLoadingChildren(true);

    const { data: parent } = await fetchParentId(session);
    if (!fresh()) return;

    if (!parent) {
      setLoadingChildren(false);
      return;
    }

    const { data: links } = await fetchChildLinks(parent.id);
    if (!fresh()) return;

    const childList: Child[] = childrenOf(links);

    setChildren(childList);
    if (childList.length > 0) {
      setSelectedChildId((prev) => prev ?? childList[0].id);
    }
    setLoadingChildren(false);
  }, [session]);

  const loadAttendance = useCallback(async () => {
    if (!selectedChildId) return;
    const myLoadId = ++loadIdRef.current;
    const fresh = () => myLoadId === loadIdRef.current;
    setLoadingRecords(true);

    const { data } = await fetchAttendance(selectedChildId);

    const mapped: AttendanceRecord[] = recordsOf(data);

    if (!fresh()) return;
    setRecords(mapped);

    const { data: enrolments } = await fetchActiveEnrolments(selectedChildId);

    const today = todayInSg();
    const horizon = addDays(today, UPCOMING_HORIZON_DAYS);
    const activeClasses = activeClassesOf(enrolments);

    if (!fresh()) return;
    setHasExpectedLesson(hasExpectedLessonOf(activeClasses, today));

    const activeClassIds = activeClasses
      .map(({ cls }) => cls?.id as string | undefined)
      .filter((id): id is string => !!id);

    const [
      { data: holidayRows, error: holidayErr },
      { data: makeupRows, error: makeupErr },
      { data: extraRows, error: extraErr },
      { data: cancelledRows, error: cancelledErr },
    ] = await Promise.all([
      fetchUpcomingHolidays(today, horizon),
      fetchUpcomingMakeups(selectedChildId, today, horizon),
      activeClassIds.length
        ? fetchUpcomingExtras(activeClassIds, today, horizon)
        : Promise.resolve({ data: [] as ExtraLessonRow[], error: null }),
      activeClassIds.length
        ? fetchUpcomingCancelled(activeClassIds, today, horizon)
        : Promise.resolve({ data: [] as CancelledLessonRow[], error: null }),
    ]);

    if (!fresh()) return;

    if (makeupErr) console.warn("upcoming: make-up read failed", makeupErr.message);
    if (extraErr) console.warn("upcoming: extra-lesson read failed", extraErr.message);
    if (cancelledErr) console.warn("upcoming: cancelled-lesson read failed", cancelledErr.message);

    if (holidayErr) {
      console.warn("upcoming: holiday read failed", holidayErr.message);
      setUpcoming([]);
      setLoadingRecords(false);
      return;
    }

    const holidays = new Set(
      (holidayRows ?? []).map((h) => h.holiday_date as string)
    );

    const enrolmentInputs = enrolmentInputsOf(activeClasses);

    const makeupInputs = makeupInputsOf(makeupRows);

    const extraInputs = extraInputsOf(extraRows);

    const cancelledInputs = cancelledInputsOf(cancelledRows);

    setUpcoming(
      computeUpcomingLessons(
        enrolmentInputs,
        today,
        holidays,
        makeupInputs,
        extraInputs,
        cancelledInputs
      )
    );

    setLoadingRecords(false);
  }, [selectedChildId]);

  const selectedChild = children.find((c) => c.id === selectedChildId) ?? null;
  const filtered = records.filter((r) => matchesFilter(r.status, filter));

  return {
    children,
    selectedChildId,
    setSelectedChildId,
    records,
    filter,
    setFilter,
    loadingChildren,
    loadingRecords,
    hasExpectedLesson,
    upcoming,
    loadChildren,
    loadAttendance,
    selectedChild,
    filtered,
  };
}
