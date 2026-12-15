
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export function loadClass(id: string) {
  return supabase
      .from("classes")
      .select(`
        title,
        day_of_week,
        start_time,
        end_time,
        locations(name),
        student_class_enrolments(
          is_active,
          enrolled_at,
          unenrolled_at,
          student_id,
          students(id, full_name, date_of_birth, tenant_levels(label, note, tenant_level_skills(label, sort_order)))
        )
      `)
      .eq("id", id)
      .single();
}

export function loadPastSessions(id: string, todayDate: string) {
  return supabase
      .from("lesson_sessions")
      .select(`
        id,
        session_date,
        cancelled_at,
        cancellation_reason,
        attendance(id, student_id, status)
      `)
      .eq("class_id", id)
      .lte("session_date", todayDate)
      .order("session_date", { ascending: false });
}

export function loadUpcomingExtras(id: string, todayDate: string) {
  return supabase
      .from("lesson_sessions")
      .select("id, session_date, off_schedule_reason")
      .eq("class_id", id)
      .gt("session_date", todayDate)
      .not("off_schedule_reason", "is", null)
      .order("session_date", { ascending: true });
}

export function loadTrialBookings(id: string, winStart: string) {
  return supabase
          .from("trial_bookings")
          .select("student_id, session_date")
          .eq("class_id", id)
          .is("cancelled_at", null)
          .gte("session_date", winStart);
}

export function loadMakeupBookings(id: string, winStart: string) {
  return supabase
          .from("makeup_bookings")
          .select("student_id, session_date")
          .eq("class_id", id)
          .is("cancelled_at", null)
          .gte("session_date", winStart);
}

export function loadGuestNames(guestIds: string[]) {
  return supabase
        .from("students")
        .select("id, full_name")
        .in("id", guestIds);
}

type ClassData = DataOf<typeof loadClass>;
type EnrolmentData = ClassData["student_class_enrolments"][number];
export type RosterEnrolmentRow = Omit<EnrolmentData, "students"> & {
  students: RlsNullable<EnrolmentData["students"], "tenant_levels">;
};
export type RosterClassRow = Omit<RlsNullable<ClassData, "locations">, "student_class_enrolments"> & {
  student_class_enrolments: RosterEnrolmentRow[];
};
export type PastSessionRow = DataOf<typeof loadPastSessions>[number];
export type UpcomingExtraRow = DataOf<typeof loadUpcomingExtras>[number];
export type RosterBookingRow =
  | DataOf<typeof loadTrialBookings>[number]
  | DataOf<typeof loadMakeupBookings>[number];
export type GuestNameRow = DataOf<typeof loadGuestNames>[number];
