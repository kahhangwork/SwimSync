import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable, TablesInsert } from "@/lib/database.overrides";
import type { buildAttendanceRows } from "@/lib/attendancePayload";


export const loadClass = (id: string) =>
  supabase
        .from("classes")
        .select(`
        title,
        day_of_week,
        coach_id,
        student_class_enrolments(
          is_active,
          enrolled_at,
          unenrolled_at,
          students(id, full_name)
        )
      `)
        .eq("id", id)
        .single();

export const loadMyCoach = (profileId: string) =>
  supabase
            .from("coaches")
            .select("id")
            .eq("profile_id", profileId)
            .maybeSingle();

export const loadSession = (id: string, date: string) =>
  supabase
      .from("lesson_sessions")
      .select("id, cancelled_at, cancellation_reason")
      .eq("class_id", id)
      .eq("session_date", date)
      .maybeSingle();

export const loadMyRosterRow = (sid: string) =>
  supabase
              .from("session_coaches")
              .select("coach_id")
              .eq("lesson_session_id", sid)
              .maybeSingle();

export const loadAttendance = (sid: string) =>
  supabase
          .from("attendance")
          .select("id, student_id, status, marked_by, last_edited_by, students(id, full_name), marker:profiles!attendance_marked_by_fkey(full_name), editor:profiles!attendance_last_edited_by_fkey(full_name)")
          .eq("lesson_session_id", sid);

export const loadTrialBookings = (id: string, date: string) =>
  supabase
      .from("trial_bookings")
      .select("student_id, students(id, full_name)")
      .eq("class_id", id)
      .eq("session_date", date)
      .is("cancelled_at", null);

export const loadMakeupBookings = (id: string, date: string) =>
  supabase
      .from("makeup_bookings")
      .select("student_id, students(id, full_name)")
      .eq("class_id", id)
      .eq("session_date", date)
      .is("cancelled_at", null);

export const loadNotices = (id: string, date: string) =>
  supabase
      .from("absence_notices")
      .select("id, student_id")
      .eq("class_id", id)
      .eq("session_date", date)
      .is("withdrawn_at", null);

export const loadCoachRecord = (profileId: string) =>
  supabase
      .from("coaches")
      .select("id")
      .eq("profile_id", profileId)
      .single();

export const loadSessionId = (id: string, date: string) =>
  supabase
        .from("lesson_sessions")
        .select("id")
        .eq("class_id", id)
        .eq("session_date", date)
        .maybeSingle();

export const createSession = (id: string, date: string) =>
  supabase
        .from("lesson_sessions")
        .insert({ class_id: id, session_date: date, status: "scheduled" })
        .select("id")
        .single();

export const upsertAttendance = (rows: ReturnType<typeof buildAttendanceRows>) =>
  supabase
      .from("attendance")
      .upsert(rows, { onConflict: "lesson_session_id,student_id" });

export const deleteAbsences = (sid: string, coachIds: string[]) =>
  supabase
              .from("session_coach_absences")
              .delete()
              .eq("lesson_session_id", sid)
              .in("coach_id", coachIds);

export const upsertAbsences = (
  rows: { lesson_session_id: string; coach_id: string; tenant_id: string; marked_by: string }[]
) =>
  supabase.from("session_coach_absences").upsert(
              rows,
              { onConflict: "lesson_session_id,coach_id" }
            );

export const insertAuditLog = (row: TablesInsert<"audit_log">) =>
  supabase.from("audit_log").insert(row);

export type EnrolmentRow = DataOf<typeof loadClass>["student_class_enrolments"][number];
export type AttendanceLoadRow = RlsNullable<DataOf<typeof loadAttendance>[number], "students" | "marker" | "editor">;
export type GuestBookingRow =
  | RlsNullable<DataOf<typeof loadTrialBookings>[number], "students">
  | RlsNullable<DataOf<typeof loadMakeupBookings>[number], "students">;
