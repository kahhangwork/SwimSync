
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";
import { ROW_LIMIT, CLASS_SELECT } from "../constants";

type Coach = { id: string };

export const fetchCoach = (session: { id: string }) =>
  supabase.from("coaches").select("id, tenant_id").eq("profile_id", session.id).single();

export const fetchOwnedClasses = (coach: Coach) =>
  supabase
    .from("classes")
    .select(CLASS_SELECT)
    .eq("coach_id", coach.id)
    .eq("is_active", true)
    .order("start_time", { ascending: true });

export const fetchRosterRows = (coach: Coach, rangeStart: string, rangeEnd: string) =>
  supabase
    .from("session_coaches")
    .select("lesson_session_id, lesson_sessions!inner(id, class_id, session_date)")
    .eq("coach_id", coach.id)
    .gte("lesson_sessions.session_date", rangeStart)
    .lte("lesson_sessions.session_date", rangeEnd)
    .limit(ROW_LIMIT);

export const fetchCoveredClasses = (coveredClassIds: string[]) =>
  supabase.from("classes").select(CLASS_SELECT).in("id", coveredClassIds);

export const fetchShadowAssignments = (coach: Coach, todayDate: string) =>
  supabase
    .from("class_shadow_coaches")
    .select("class_id, effective_from, effective_to")
    .eq("coach_id", coach.id)
    .lte("effective_from", todayDate)
    .or(`effective_to.is.null,effective_to.gte.${todayDate}`)
    .limit(ROW_LIMIT);

export const fetchShadowedClasses = (shadowClassIds: string[]) =>
  supabase.from("classes").select(CLASS_SELECT).in("id", shadowClassIds);

export const fetchWindowSessions = (classIds: string[], rangeStart: string, rangeEnd: string) =>
  supabase
    .from("lesson_sessions")
    .select("id, class_id, session_date, cancelled_at, cancellation_reason, attendance(student_id, status)")
    .in("class_id", classIds)
    .gte("session_date", rangeStart)
    .lte("session_date", rangeEnd)
    .limit(ROW_LIMIT);

export const fetchTrialBookings = (classIds: string[], rangeStart: string, rangeEnd: string) =>
  supabase
    .from("trial_bookings")
    .select("class_id, student_id, session_date, students(full_name)")
    .is("cancelled_at", null)
    .in("class_id", classIds)
    .gte("session_date", rangeStart)
    .lte("session_date", rangeEnd)
    .limit(ROW_LIMIT);

export const fetchMakeupBookings = (classIds: string[], rangeStart: string, rangeEnd: string) =>
  supabase
    .from("makeup_bookings")
    .select("class_id, student_id, session_date, students(full_name)")
    .is("cancelled_at", null)
    .in("class_id", classIds)
    .gte("session_date", rangeStart)
    .lte("session_date", rangeEnd)
    .limit(ROW_LIMIT);

export const fetchNotices = (classIds: string[], rangeStart: string, rangeEnd: string) =>
  supabase
    .from("absence_notices")
    .select("class_id, student_id, session_date")
    .is("withdrawn_at", null)
    .in("class_id", classIds)
    .gte("session_date", rangeStart)
    .lte("session_date", rangeEnd)
    .limit(ROW_LIMIT);

export const fetchHolidays = (coach: { tenant_id: string }, rangeStart: string, rangeEnd: string) =>
  supabase
    .from("tenant_public_holidays")
    .select("holiday_date, name")
    .eq("tenant_id", coach.tenant_id)
    .gte("holiday_date", rangeStart)
    .lte("holiday_date", rangeEnd);

type ClassRow = RlsNullable<DataOf<typeof fetchOwnedClasses>[number], "locations" | "coaches">;
type EnrolmentRow = ClassRow["student_class_enrolments"][number];
export type ScheduleClassRow = Omit<ClassRow, "student_class_enrolments" | "coaches"> & {
  coaches: RlsNullable<NonNullable<ClassRow["coaches"]>, "profiles"> | null;
  student_class_enrolments: RlsNullable<EnrolmentRow, "students">[];
};
export type RosterRow = DataOf<typeof fetchRosterRows>[number];
export type ShadowAssignmentRow = DataOf<typeof fetchShadowAssignments>[number];
export type WindowSessionRow = DataOf<typeof fetchWindowSessions>[number];
export type BookingRow =
  | RlsNullable<DataOf<typeof fetchTrialBookings>[number], "students">
  | RlsNullable<DataOf<typeof fetchMakeupBookings>[number], "students">;
export type NoticeRow = DataOf<typeof fetchNotices>[number];
export type HolidayRow = DataOf<typeof fetchHolidays>[number];
