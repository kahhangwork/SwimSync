import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { mergeRoster } from "@/lib/attendanceRoster";
import { checkMarkableDate, type MarkableCheck } from "@/lib/attendanceWindow";
import type { ResolvedSession } from "@/lib/attendanceSession";
import { todayInSg, type DayOfWeek } from "@/lib/lessonDates";
import { lessonRole, canMark, type LessonRole } from "@/lib/coachRoster";
import type { AttState, DBStatus, StudentRow } from "../types";
import type { AttendanceLoadRow } from "../dao/markAttendance.repo";
import {
  cancelledBlock,
  enrolledOn,
  guestRows,
  initialAttendance,
  loadedStatusesOf,
  LOAD_FAILED,
  marksChanged,
  noticesOf,
  shadowRows,
  stillExpected,
  withNotices,
  type ChangedMark,
} from "./attendanceRows";
import {
  loadAttendance,
  loadClass,
  loadMakeupBookings,
  loadMyCoach,
  loadMyRosterRow,
  loadNotices,
  loadSession,
  loadTrialBookings,
} from "../dao/markAttendance.repo";
import {
  fetchFloor,
  isActiveClassShadow,
  isMainOnSession,
  sessionShadowCoaches,
} from "../dao/markAttendance.rpc";

type Refreshed = { students: StudentRow[]; told: ReadonlyMap<string, string>; changed: ChangedMark[] };

export function useAttendanceLoad(id: string, date: string) {
  const session = useAppStore((s) => s.session);

  const [classTitle, setClassTitle] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [attendance, setAttendance] = useState<Record<string, AttState>>({});
  const loadedStatuses = useRef<Record<string, DBStatus | null>>({});
  const [resolved, setResolved] = useState<ResolvedSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState<MarkableCheck | null>(null);
  const [shadowsHere, setShadowsHere] = useState<
    { coach_id: string; name: string; present: boolean }[]
  >([]);
  const [shadowsFailed, setShadowsFailed] = useState(false);
  const [role, setRole] = useState<LessonRole>("owner");
  const [told, setTold] = useState<ReadonlyMap<string, string>>(new Map());
  const [noticesFailed, setNoticesFailed] = useState(false);
  const loadToken = useRef(0);

  async function load() {
    const token = ++loadToken.current;
    setLoading(true);

    setResolved(null);
    setBlocked(null);
    setStudents([]);
    setAttendance({});
    setRole("owner");
    setTold(new Map());
    setNoticesFailed(false);
    setShadowsFailed(false);

    const [{ data: cls }, { data: me }] = await Promise.all([
      loadClass(id),
      session?.id
        ? loadMyCoach(session.id)
        : Promise.resolve({ data: null as { id: string } | null }),
    ]);

    if (token !== loadToken.current) return;

    if (!cls) {
      setBlocked({
        ok: false,
        title: "That class could not be loaded",
        detail: "Go back and try again, or ask your admin to check the class.",
      });
      setResolved({ date, sessionId: null });
      setLoading(false);
      return;
    }

    setClassTitle(cls.title);

    const enrolledOnDate: StudentRow[] = enrolledOn(cls.student_class_enrolments, date);

    const markableFloorPromise = fetchFloor();

    const { data: existingSession, error: sessionError } = await loadSession(id, date);
    const sid: string | null = existingSession?.id ?? null;

    if (token !== loadToken.current) return;

    if (sessionError) {
      setBlocked(LOAD_FAILED);
      setResolved({ date, sessionId: null });
      setLoading(false);
      return;
    }

    if (existingSession?.cancelled_at) {
      const reason = existingSession.cancellation_reason as string | null;
      setBlocked(cancelledBlock(cls.title, date, reason));
      setResolved({ date, sessionId: sid });
      setLoading(false);
      return;
    }

    setResolved({ date, sessionId: sid });

    const ownsClass = !me?.id || cls.coach_id === me.id;
    const [{ data: myRosterRow }, { data: amClassShadow }, isMain] =
      await Promise.all([
        sid
          ? loadMyRosterRow(sid)
          : Promise.resolve({ data: null as { coach_id: string } | null }),
        isActiveClassShadow(id),
        sid ? isMainOnSession(sid) : Promise.resolve(ownsClass),
      ]);

    if (token !== loadToken.current) return;

    const lessonIsMine = lessonRole({
      ownsClass,
      isSubstitute: Boolean(myRosterRow) && !ownsClass,
      isClassShadow: amClassShadow === true,
      coveredOut: !isMain,
    });
    setRole(lessonIsMine);

    if (canMark(lessonIsMine)) {
      const { data: shadowRoster, error: shadowError } = await sessionShadowCoaches(id, date);

      if (token !== loadToken.current) return;

      setShadowsHere(shadowRows(shadowRoster));
      setShadowsFailed(Boolean(shadowError));
    } else {
      setShadowsHere([]);
    }

    const windowFloor = await markableFloorPromise;

    if (token !== loadToken.current) return;

    const check = checkMarkableDate({
      date,
      today: todayInSg(),
      classDayOfWeek: cls.day_of_week as DayOfWeek,
      classTitle: cls.title,
      sessionExists: sid !== null,
      windowFloor,
    });
    if (!check.ok) {
      setBlocked(check);
      setLoading(false);
      return;
    }
    setBlocked(null);

    const [
      { data: attData, error: attError },
      { data: booked, error: bookedError },
      { data: makeupBooked, error: makeupError },
      { data: noticeRows, error: noticeError },
    ] = await Promise.all([
      sid
        ? loadAttendance(sid)
        : Promise.resolve({ data: [] as AttendanceLoadRow[], error: null }),
      loadTrialBookings(id, date),
      loadMakeupBookings(id, date),
      loadNotices(id, date),
    ]);

    if (token !== loadToken.current) return;

    if (attError || bookedError || makeupError) {
      setBlocked(LOAD_FAILED);
      setLoading(false);
      return;
    }

    const roster = mergeRoster(
      enrolledOnDate,
      guestRows(attData),
      guestRows(booked),
      guestRows(makeupBooked)
    );

    setStudents(roster);

    const initAtt = initialAttendance(roster, attData, sid);

    const informed = noticesOf(noticeRows);
    setTold(informed);
    setNoticesFailed(Boolean(noticeError));
    setAttendance(withNotices(initAtt, informed));
    loadedStatuses.current = loadedStatusesOf(initAtt);
    setLoading(false);
  }

  async function refresh(sid: string): Promise<Refreshed | "unreadable" | "superseded"> {
    const token = loadToken.current;
    const [marks, notices, trials, makeups] = await Promise.all([
      loadAttendance(sid),
      loadNotices(id, date),
      loadTrialBookings(id, date),
      loadMakeupBookings(id, date),
    ]);
    if (token !== loadToken.current) return "superseded";
    if (notices.error) setNoticesFailed(true);
    if (marks.error || notices.error || trials.error || makeups.error) return "unreadable";
    setNoticesFailed(false);
    const now = noticesOf(notices.data);
    const before = loadedStatuses.current;
    const here = stillExpected(students, [...(trials.data ?? []), ...(makeups.data ?? [])], marks.data);
    const changed = marksChanged(here, before, marks.data);
    loadedStatuses.current = { ...before, ...Object.fromEntries(changed.map((c) => [c.student.id, c.status])) };
    setTold(now);
    setStudents(here);
    return { students: here, told: now, changed };
  }

  return {
    classTitle,
    students,
    attendance,
    setAttendance,
    loadedStatuses,
    resolved,
    setResolved,
    loading,
    blocked,
    shadowsHere,
    setShadowsHere,
    shadowsFailed,
    role,
    told,
    noticesFailed,
    refresh,
    load,
  };
}
