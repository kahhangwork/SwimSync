import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type Session = { id: string };

export const fetchParentId = (session: Session) =>
  supabase
    .from("parents")
    .select("id")
    .eq("profile_id", session.id)
    .single();

export const fetchChildLinks = (parentId: string) =>
  supabase
    .from("parent_students")
    .select("students(id, full_name, assignment_status, is_active)")
    .eq("parent_id", parentId);

export const fetchAttendance = (childId: string) =>
  supabase
    .from("attendance")
    .select(`
        id,
        status,
        lesson_sessions(
          session_date,
          classes(title)
        )
      `)
    .eq("student_id", childId);

export const fetchActiveEnrolments = (childId: string) =>
  supabase
    .from("student_class_enrolments")
    .select("enrolled_at, classes(id, day_of_week, title, start_time, end_time)")
    .eq("student_id", childId)
    .eq("is_active", true);

export const fetchUpcomingHolidays = (today: string, horizon: string) =>
  supabase
    .from("tenant_public_holidays")
    .select("holiday_date")
    .gte("holiday_date", today)
    .lte("holiday_date", horizon);

export const fetchUpcomingMakeups = (childId: string, today: string, horizon: string) =>
  supabase
    .from("makeup_bookings")
    .select(
      "id, session_date, classes!makeup_bookings_class_id_fkey(id, title, start_time, end_time)"
    )
    .eq("student_id", childId)
    .is("cancelled_at", null)
    .gte("session_date", today)
    .lte("session_date", horizon);

export const fetchUpcomingExtras = (classIds: string[], today: string, horizon: string) =>
  supabase
    .from("lesson_sessions")
    .select("class_id, session_date, start_time, end_time, classes(title)")
    .not("off_schedule_reason", "is", null)
    .is("cancelled_at", null)
    .in("class_id", classIds)
    .gte("session_date", today)
    .lte("session_date", horizon);

export const fetchUpcomingCancelled = (classIds: string[], today: string, horizon: string) =>
  supabase
    .from("lesson_sessions")
    .select("class_id, session_date, start_time, end_time, cancellation_reason, classes(title)")
    .not("cancelled_at", "is", null)
    .in("class_id", classIds)
    .gte("session_date", today)
    .lte("session_date", horizon);

type AttendanceData = DataOf<typeof fetchAttendance>[number];
type LessonData = NonNullable<AttendanceData["lesson_sessions"]>;
export type ChildLinkRow = RlsNullable<DataOf<typeof fetchChildLinks>[number], "students">;
export type ChildAttendanceRow = Omit<AttendanceData, "lesson_sessions"> & {
  lesson_sessions: RlsNullable<LessonData, "classes"> | null;
};
export type ActiveEnrolmentRow = RlsNullable<DataOf<typeof fetchActiveEnrolments>[number], "classes">;
export type HolidayRow = DataOf<typeof fetchUpcomingHolidays>[number];
export type MakeupRow = RlsNullable<DataOf<typeof fetchUpcomingMakeups>[number], "classes">;
export type ExtraLessonRow = RlsNullable<DataOf<typeof fetchUpcomingExtras>[number], "classes">;
export type CancelledLessonRow = RlsNullable<DataOf<typeof fetchUpcomingCancelled>[number], "classes">;
