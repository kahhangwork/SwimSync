import type { DbStatus } from "@/lib/attendanceSummary";
import { ROW_LIMIT } from "../constants";
import type { CoachChild } from "../types";
import type {
  BookingRow,
  NoticeRow,
  RosterRow,
  ScheduleClassRow,
  ShadowAssignmentRow,
  WindowSessionRow,
} from "../dao/schedule.repo";

export function coveredClassIdsOf(
  rosteredDates: Map<string, string[]>,
  ownedClassIds: Set<string>
): string[] {
  return [...rosteredDates.keys()].filter(
    (id) => !ownedClassIds.has(id)
  );
}

export function shadowClassIdsOf(
  shadowRows: ShadowAssignmentRow[] | null,
  ownedClassIds: Set<string>,
  coveredClassIds: string[]
): string[] {
  return [
    ...new Set((shadowRows ?? []).map((r) => r.class_id as string)),
  ].filter((id) => !ownedClassIds.has(id) && !coveredClassIds.includes(id));
}

export type CoachClass = { cls: ScheduleClassRow; owned: boolean; shadowed: boolean };

export function coachClassesOf(
  ownedClasses: ScheduleClassRow[],
  coveredRes: { data: ScheduleClassRow[] | null },
  shadowRes: { data: ScheduleClassRow[] | null },
  shadowedClassIds: Set<string>
): CoachClass[] {
  const coachClasses: { cls: ScheduleClassRow; owned: boolean; shadowed: boolean }[] = [
    ...ownedClasses.map((cls) => ({ cls, owned: true, shadowed: false })),
    ...(coveredRes.data ?? []).map((cls) => ({
      cls,
      owned: false,
      shadowed: shadowedClassIds.has(cls.id),
    })),
    ...(shadowRes.data ?? []).map((cls) => ({
      cls,
      owned: false,
      shadowed: shadowedClassIds.has(cls.id),
    })),
  ];
  return coachClasses;
}

export type SessionInfo = {
  id: string;
  cancelled: boolean;
  cancelReason: string | null;
  markedStudentIds: Set<string>;
  statusByStudent: Map<string, DbStatus>;
};

export function sessionIndex(windowSessions: WindowSessionRow[]): {
  sessionByClassDate: Map<string, SessionInfo>;
  sessionDatesByClass: Map<string, string[]>;
} {
  const sessionByClassDate = new Map<string, SessionInfo>();
  const sessionDatesByClass = new Map<string, string[]>();
  windowSessions.forEach((s) => {
    sessionByClassDate.set(`${s.class_id}:${s.session_date}`, {
      id: s.id,
      cancelled: s.cancelled_at != null,
      cancelReason: s.cancellation_reason ?? null,
      markedStudentIds: new Set(
        (s.attendance ?? []).map((a) => a.student_id)
      ),
      statusByStudent: new Map(
        (s.attendance ?? []).map((a) => [a.student_id, a.status])
      ),
    });
    const dates = sessionDatesByClass.get(s.class_id as string) ?? [];
    dates.push(s.session_date as string);
    sessionDatesByClass.set(s.class_id as string, dates);
  });
  return { sessionByClassDate, sessionDatesByClass };
}

export function bookedIndex(
  bookingRows: BookingRow[],
  makeupRows: BookingRow[]
): Map<string, Map<string, string[]>> {
  const bookedByClassDate = new Map<string, Map<string, string[]>>();
  for (const b of [...bookingRows, ...makeupRows]) {
    const perClass =
      bookedByClassDate.get(b.class_id as string) ?? new Map<string, string[]>();
    const list = perClass.get(b.session_date as string) ?? [];
    list.push(b.student_id as string);
    perClass.set(b.session_date as string, list);
    bookedByClassDate.set(b.class_id as string, perClass);
  }
  return bookedByClassDate;
}

export function childNames(
  coachClasses: CoachClass[],
  bookings: BookingRow[]
): Map<string, string> {
  const names = new Map<string, string>();
  for (const b of bookings) if (b.students) names.set(b.student_id, b.students.full_name);
  for (const { cls } of coachClasses) {
    for (const e of cls.student_class_enrolments ?? []) {
      if (e.students) names.set(e.student_id, e.students.full_name);
    }
  }
  return names;
}

export function makeupsOf(rows: BookingRow[]): Set<string> {
  return new Set(rows.map((r) => `${r.class_id}:${r.session_date}:${r.student_id}`));
}

export function noticesByLesson(rows: NoticeRow[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const n of rows) {
    const key = `${n.class_id}:${n.session_date}`;
    out.set(key, (out.get(key) ?? new Set<string>()).add(n.student_id));
  }
  return out;
}

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export function childrenOf(coachClasses: CoachClass[]): CoachChild[] {
  const byId = new Map<string, CoachChild>();
  for (const { cls } of coachClasses) {
    for (const e of cls.student_class_enrolments ?? []) {
      if (!e.is_active || !e.students) continue;
      const child = byId.get(e.student_id) ?? { id: e.student_id, name: e.students.full_name, classes: [] };
      child.classes.push({ title: cls.title, dayOfWeek: cls.day_of_week, startTime: cls.start_time });
      byId.set(e.student_id, child);
    }
  }
  for (const child of byId.values()) {
    child.classes.sort(
      (a, b) => WEEKDAYS.indexOf(a.dayOfWeek) - WEEKDAYS.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime)
    );
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function isTruncated({
  windowSessions,
  bookingRows,
  makeupRows,
  rosterRes,
}: {
  windowSessions: WindowSessionRow[];
  bookingRows: BookingRow[];
  makeupRows: BookingRow[];
  rosterRes: { data: RosterRow[] | null };
}): boolean {
  return (
    windowSessions.length >= ROW_LIMIT ||
      bookingRows.length >= ROW_LIMIT ||
      makeupRows.length >= ROW_LIMIT ||
      (rosterRes.data?.length ?? 0) >= ROW_LIMIT
  );
}
