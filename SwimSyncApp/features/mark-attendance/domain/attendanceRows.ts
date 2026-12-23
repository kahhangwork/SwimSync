import { toSgDate } from "@/lib/lessonDates";
import type { MarkableCheck } from "@/lib/attendanceWindow";
import type { AttState, DBStatus, StudentRow } from "../types";
import { formatDate, fromDBStatus, toDBStatus } from "./attendanceStatus";
import type { AttendanceLoadRow, EnrolmentRow, GuestBookingRow } from "../dao/markAttendance.repo";
import type { ShadowCoachRow } from "../dao/markAttendance.rpc";

export function enrolledOn(enrolments: EnrolmentRow[] | null | undefined, date: string): StudentRow[] {
  return (enrolments ?? [])
    .filter((e) => {
      const from = toSgDate(e.enrolled_at);
      const until = e.unenrolled_at ? toSgDate(e.unenrolled_at) : null;
      return from <= date && (until === null || date <= until);
    })
    .map((e) => ({
      id: e.students.id,
      full_name: e.students.full_name,
    }));
}

export function guestRows(
  rows: (AttendanceLoadRow | GuestBookingRow)[] | null | undefined
): StudentRow[] {
  return (rows ?? [])
    .map((a) => a.students)
    .filter(Boolean)
    .map((s) => ({ id: s!.id, full_name: s!.full_name }));
}

export function initialAttendance(
  roster: readonly StudentRow[],
  attData: AttendanceLoadRow[] | null | undefined,
  sid: string | null
): Record<string, AttState> {
  const initAtt: Record<string, AttState> = {};
  if (sid) {
    for (const student of roster) {
      const existing = (attData ?? []).find(
        (a) => a.student_id === student.id
      );
      if (existing) {
        const parsed = fromDBStatus(existing.status as DBStatus);
        initAtt[student.id] = {
          top: parsed.top,
          sub: parsed.sub,
        };
      } else {
        initAtt[student.id] = { top: "unmarked", sub: null };
      }
    }
  } else {
    for (const student of roster) {
      initAtt[student.id] = { top: "unmarked", sub: null };
    }
  }
  return initAtt;
}

export function loadedStatusesOf(
  initAtt: Record<string, AttState>
): Record<string, DBStatus | null> {
  return Object.fromEntries(
    Object.entries(initAtt).map(([id, st]) => [id, toDBStatus(st.top, st.sub)])
  );
}

export function shadowRows(
  shadowRoster: ShadowCoachRow[] | null | undefined
): { coach_id: string; name: string; present: boolean }[] {
  return (shadowRoster ?? []).map((r) => ({
    coach_id: r.coach_id,
    name: r.full_name ?? "Unknown coach",
    present: !r.absent,
  }));
}

export function cancelledBlock(
  classTitle: string,
  date: string,
  reason: string | null
): MarkableCheck {
  return {
    ok: false,
    title: "This lesson was cancelled",
    detail: `Your business's admin cancelled ${classTitle || "this lesson"} on ${formatDate(date)}${
      reason ? ` — ${reason}` : ""
    }. Nothing is marked for a cancelled lesson; if it is going ahead after all, ask them to restore it.`,
  };
}

export const LOAD_FAILED: Extract<MarkableCheck, { ok: false }> = {
  ok: false,
  title: "This lesson could not be loaded",
  detail: "Check your connection and try again.",
};

export function withNotices(
  marks: Record<string, AttState>,
  told: ReadonlySet<string>
): Record<string, AttState> {
  return Object.fromEntries(
    Object.entries(marks).map(([id, state]) => [
      id,
      told.has(id) && state.top === "unmarked" ? { top: "absent" as const, sub: null } : state,
    ])
  );
}
