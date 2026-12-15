import {
  toSgDate,
  type DayOfWeek,
} from "@/lib/lessonDates";
import { lessonDatesInRange } from "@/lib/scheduleWeek";
import {
  type EnrolmentSpan,
  expectedStudentsOn,
} from "@/lib/attendanceCompleteness";
import {
  lessonProgress,
  summariseStatuses,
  formatSummary,
  type DbStatus,
} from "@/lib/attendanceSummary";
import type { Student, Session, ClassInfo, Guest, Extra } from "@/features/roster/types";
import type {
  GuestNameRow,
  PastSessionRow,
  RosterBookingRow,
  RosterClassRow,
  UpcomingExtraRow,
} from "../dao/roster.repo";

export function toClassInfo(cls: RosterClassRow): ClassInfo {
  return {
    title: cls.title,
    day_of_week: cls.day_of_week,
    start_time: cls.start_time,
    end_time: cls.end_time,
    location_name: cls.locations?.name ?? "—",
  };
}

export function toActiveStudents(cls: RosterClassRow): Student[] {
  return (cls.student_class_enrolments ?? [])
    .filter((e) => e.is_active)
    .map((e) => ({
      id: e.students.id,
      full_name: e.students.full_name,
      date_of_birth: e.students.date_of_birth,
      level_label: e.students.tenant_levels?.label ?? null,
      level_note: e.students.tenant_levels?.note ?? null,
      level_skills: [...(e.students.tenant_levels?.tenant_level_skills ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((sk) => sk.label),
    }));
}

export function toUpcomingExtras(extraData: UpcomingExtraRow[] | null): Extra[] {
  return (extraData ?? []).map((s) => ({
    id: s.id as string,
    session_date: s.session_date as string,
    reason: s.off_schedule_reason as string,
  }));
}

export function toEnrolmentSpans(cls: RosterClassRow): EnrolmentSpan[] {
  return (
    cls.student_class_enrolments ?? []
  ).map((e) => ({
    studentId: (e.student_id ?? e.students?.id) as string,
    from: toSgDate(e.enrolled_at),
    until: e.unenrolled_at ? toSgDate(e.unenrolled_at) : null,
  }));
}

export function upcomingBookings(rows: RosterBookingRow[] | null, today: string): RosterBookingRow[] {
  return (rows ?? [])
    .filter((b) => (b.session_date as string) >= today)
    .sort((a, b) =>
      (a.session_date as string).localeCompare(b.session_date as string)
    );
}

export function guestIdsOf(upcoming: RosterBookingRow[], upcomingMk: RosterBookingRow[]): string[] {
  return [
    ...new Set([
      ...upcoming.map((b) => b.student_id),
      ...upcomingMk.map((b) => b.student_id),
    ]),
  ];
}

export function nameByIdOf(guestRows: GuestNameRow[] | null): Map<string, string> {
  return new Map(
    (guestRows ?? []).map((s) => [s.id as string, s.full_name as string])
  );
}

export function namedGuests(
  upcoming: RosterBookingRow[],
  nameById: Map<string, string>,
  fallback: string
): Guest[] {
  return upcoming.map((b) => ({
    id: b.student_id as string,
    full_name: nameById.get(b.student_id as string) ?? fallback,
    session_date: b.session_date as string,
  }));
}

export function bookedByDateOf(
  bookingRows: RosterBookingRow[] | null,
  makeupBookingRows: RosterBookingRow[] | null
): Map<string, string[]> {
  const bookedByDate = new Map<string, string[]>();
  for (const b of [...(bookingRows ?? []), ...(makeupBookingRows ?? [])]) {
    const list = bookedByDate.get(b.session_date as string) ?? [];
    list.push(b.student_id as string);
    bookedByDate.set(b.session_date as string, list);
  }
  return bookedByDate;
}

export function buildSessions(args: {
  sessionData: PastSessionRow[] | null;
  enrolmentSpans: EnrolmentSpan[];
  bookedByDate: Map<string, string[]>;
  dayOfWeek: DayOfWeek;
  winStart: string;
  todayDate: string;
}): { rows: Session[]; target: { date: string } | null } {
  const { sessionData, enrolmentSpans, bookedByDate, dayOfWeek, winStart, todayDate } = args;

  const rows: Session[] = (sessionData ?? []).map((s) => {
    const markedIds = new Set<string>(
      (s.attendance ?? []).map((a) => a.student_id)
    );
    const cancelled = s.cancelled_at != null;
    const expectedHere = cancelled
      ? expectedStudentsOn(s.session_date, [], bookedByDate)
      : expectedStudentsOn(s.session_date, enrolmentSpans, bookedByDate);
    return {
      id: s.id,
      session_date: s.session_date,
      cancelled,
      cancelReason: (s.cancellation_reason as string | null) ?? null,
      progress: lessonProgress(expectedHere, markedIds, { hasEnded: true }),
      summary: formatSummary(
        summariseStatuses(
          expectedHere,
          new Map<string, DbStatus>(
            (s.attendance ?? []).map((a) => [a.student_id, a.status])
          )
        )
      ),
    };
  });

  let target: { date: string } | null = null;

  const sessionIdByDate = new Map<string, string>(
    (sessionData ?? []).map((s) => [s.session_date as string, s.id as string])
  );
  const cancelledDates = new Set<string>(
    (sessionData ?? [])
      .filter((s) => s.cancelled_at != null)
      .map((s) => s.session_date as string)
  );
  const sessionDates = [...sessionIdByDate.keys()];
  const seen = new Set(rows.map((r) => r.session_date));

  for (const date of lessonDatesInRange(
    dayOfWeek,
    winStart,
    todayDate,
    bookedByDate.keys(),
    sessionDates
  )) {
    const expectedHere = cancelledDates.has(date)
      ? expectedStudentsOn(date, [], bookedByDate)
      : expectedStudentsOn(date, enrolmentSpans, bookedByDate);
    if (expectedHere.length === 0) continue;

    target = { date };

    if (seen.has(date)) continue;
    rows.push({
      id: null,
      session_date: date,
      progress: lessonProgress(expectedHere, undefined, { hasEnded: true }),
      summary: "",
    });
  }

  rows.sort((a, b) => b.session_date.localeCompare(a.session_date));

  return { rows, target };
}

export function duplicateNameKeys(students: Student[]): Set<string> {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const s of students) {
    const key = s.full_name.trim().toLowerCase();
    if (seen.has(key)) dupes.add(key);
    seen.add(key);
  }
  return dupes;
}
