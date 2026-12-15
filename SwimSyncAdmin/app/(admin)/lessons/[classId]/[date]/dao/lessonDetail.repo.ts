
import { supabase } from "@/lib/supabase";
import type { RlsNullable } from "@/lib/database.overrides";

export { fetchMarkableFloor } from "@/lib/markableFloor";

export function loadLessonReads(classId: string, date: string) {
  return Promise.all([
    supabase.auth.getSession(),
    supabase
      .from("classes")
      .select("id, title, day_of_week, start_time, end_time, location_id, locations(name), coach_id, category_id, colour, capacity, is_active, deactivated_at, class_categories(default_capacity)")
      .eq("id", classId)
      .maybeSingle(),
    supabase.from("lesson_sessions").select("id, cancelled_at, cancellation_reason").eq("class_id", classId).eq("session_date", date).maybeSingle(),
    supabase.from("coaches").select("id, profiles(full_name)"),
    supabase
      .from("student_class_enrolments")
      .select("student_id, enrolled_at, unenrolled_at, students(full_name)")
      .eq("class_id", classId),
    supabase.from("trial_bookings").select("id, student_id, students(full_name)").eq("class_id", classId).eq("session_date", date).is("cancelled_at", null),
    supabase.from("makeup_bookings").select("id, student_id, students(full_name)").eq("class_id", classId).eq("session_date", date).is("cancelled_at", null),
    supabase.rpc("class_coach_terms", { p_class_ids: [classId] }),
    supabase.from("class_shadow_coaches").select("class_id, coach_id, effective_from, effective_to").eq("class_id", classId),
    supabase.from("tenants").select("holiday_extension_days").limit(1).maybeSingle(),
    supabase
      .from("students")
      .select("id, full_name, is_active, student_class_enrolments(is_active, classes(id, title, category_id))")
      .order("full_name"),
  ]);
}

type LessonReads = Awaited<ReturnType<typeof loadLessonReads>>;
type DataAt<I extends 1 | 3 | 4 | 5 | 10> = NonNullable<LessonReads[I]["data"]>;
export type ClassReadRow = RlsNullable<DataAt<1>, "locations" | "class_categories">;
export type CoachReadRow = RlsNullable<DataAt<3>[number], "profiles">;
export type EnrolmentReadRow = RlsNullable<DataAt<4>[number], "students">;
export type GuestReadRow = RlsNullable<DataAt<5>[number], "students">;
type KidSelected = DataAt<10>[number];
type KidEnrolment = KidSelected["student_class_enrolments"][number];
export type KidReadRow = Omit<KidSelected, "student_class_enrolments"> & {
  student_class_enrolments: RlsNullable<KidEnrolment, "classes">[];
};

export function loadSessionReads(sid: string) {
  return Promise.all([
    supabase.from("attendance").select("student_id, status").eq("lesson_session_id", sid),
    supabase.from("session_coaches").select("id, lesson_session_id, coach_id").eq("lesson_session_id", sid),
    supabase.from("session_coach_absences").select("lesson_session_id, coach_id").eq("lesson_session_id", sid),
  ]);
}

export function deleteSessionCoach(subRowId: string) {
  return supabase.from("session_coaches").delete().eq("id", subRowId);
}
