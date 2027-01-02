
import type { Enums } from "./database.overrides";

export type ScreenSaw = { status: string | null; notice?: string | null };

export type AttendanceRowInput = {
  studentId: string;
  status: Enums<"attendance_status">;
  saw: ScreenSaw;
};

export type AttendanceRow = {
  lesson_session_id: string;
  student_id: string;
  status: Enums<"attendance_status">;
  marked_by: string;
  last_edited_by: string;
  screen_saw: ScreenSaw;
};

export function buildAttendanceRows(
  sessionId: string,
  actorProfileId: string,
  entries: readonly AttendanceRowInput[]
): AttendanceRow[] {
  return entries.map((e) => ({
    lesson_session_id: sessionId,
    student_id: e.studentId,
    status: e.status,
    marked_by: actorProfileId,
    last_edited_by: actorProfileId,
    screen_saw: e.saw,
  }));
}

export function hasUniformKeys(rows: readonly object[]): boolean {
  if (rows.length === 0) return true;
  const expected = Object.keys(rows[0]).sort().join(",");
  return rows.every((r) => Object.keys(r).sort().join(",") === expected);
}
