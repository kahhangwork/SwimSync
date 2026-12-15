import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type CategorySelectRow = DataOf<typeof loadCategories>[number];
export type TrialRateRow = DataOf<typeof loadTrialRates>[number];
export type TrialBookingRow = RlsNullable<DataOf<typeof loadBookings>[number], "students" | "classes">;
export type AttendanceSelectRow = RlsNullable<DataOf<typeof loadAttendance>[number], "lesson_sessions">;
export type StudentSelectRow = DataOf<typeof loadStudents>[number];

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function profileTenant(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
}

export function loadActiveClasses() {
  return supabase
    .from("classes")
    .select("id, title, day_of_week")
    .eq("is_active", true)
    .order("title");
}

export function loadCategories() {
  return supabase.from("class_categories").select("id, name").order("name");
}

export function loadTrialRates() {
  return supabase
    .from("trial_rates")
    .select("category_id, rate, effective_from")
    .order("effective_from", { ascending: false });
}

export function loadBookings() {
  return supabase
    .from("trial_bookings")
    .select(
      "id, session_date, student_id, class_id, students(full_name), classes(title)"
    )
    .is("cancelled_at", null)
    .order("session_date");
}

export function loadAttendance(studentIds: string[]) {
  return supabase
    .from("attendance")
    .select("student_id, lesson_sessions(session_date)")
    .in("student_id", studentIds);
}

export function loadStudents() {
  return supabase
    .from("students")
    .select("id, full_name, is_active, student_class_enrolments(is_active)")
    .order("full_name");
}


export function loadFutureLiveTrial(studentId: string, todaySg: string) {
  return supabase
    .from("trial_bookings")
    .select("session_date")
    .eq("student_id", studentId)
    .is("cancelled_at", null)
    .gte("session_date", todaySg)
    .order("session_date")
    .limit(1);
}



export function insertTrialRate(row: {
  tenant_id: string;
  category_id: string;
  rate: number;
  effective_from: string;
  created_by: string | undefined;
}) {
  return supabase.from("trial_rates").insert(row);
}
