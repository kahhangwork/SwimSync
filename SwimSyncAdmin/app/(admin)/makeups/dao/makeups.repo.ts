import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type BookingSelectRow = RlsNullable<DataOf<typeof loadBookings>[number], "students" | "classes">;
type StudentSelected = DataOf<typeof loadStudents>[number];
export type StudentSelectRow = Omit<StudentSelected, "student_class_enrolments"> & {
  student_class_enrolments: RlsNullable<StudentSelected["student_class_enrolments"][number], "classes">[];
};
export type OffScheduleRow = DataOf<typeof loadOffScheduleSessions>[number];
export type AttendanceSelectRow = RlsNullable<DataOf<typeof loadAttendance>[number], "lesson_sessions">;
export type ParentLinkRow = DataOf<typeof loadParentLinks>[number];

export function loadActiveClasses() {
  return supabase
    .from("classes")
    .select("id, title, day_of_week, category_id")
    .eq("is_active", true)
    .order("title");
}

export function loadBookings() {
  return supabase
    .from("makeup_bookings")
    .select(
      "id, session_date, student_id, students(full_name), classes!makeup_bookings_class_id_fkey(title)"
    )
    .is("cancelled_at", null)
    .order("session_date");
}

export function loadStudents() {
  return supabase
    .from("students")
    .select(
      "id, full_name, is_active, student_class_enrolments(is_active, classes(id, title, category_id))"
    )
    .order("full_name");
}

export function loadOffScheduleSessions(today: string) {
  return supabase
    .from("lesson_sessions")
    .select("class_id, session_date")
    .not("off_schedule_reason", "is", null)
    .gte("session_date", today);
}

export function loadAttendance(studentIds: string[]) {
  return supabase
    .from("attendance")
    .select("student_id, lesson_sessions(session_date)")
    .in("student_id", studentIds);
}

export function loadParentLinks(studentIds: string[]) {
  return supabase
    .from("parent_students")
    .select("parent_id, student_id")
    .in("student_id", studentIds);
}

export function loadPackageChildren() {
  return supabase.from("parent_packages").select("id, student_id").not("student_id", "is", null);
}
