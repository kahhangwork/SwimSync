import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable, TablesInsert } from "@/lib/database.overrides";
import { ROW_LIMIT } from "../constants";

type ClassSelected = DataOf<typeof loadClasses>[number];
export type ClassSelectRow = RlsNullable<
  Omit<ClassSelected, "coaches"> & {
    coaches: RlsNullable<NonNullable<ClassSelected["coaches"]>, "profiles"> | null;
  },
  "locations" | "class_categories"
>;

export function loadClasses() {
  return supabase
    .from("classes")
    .select(
      "id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, capacity, colour, is_active, deactivated_at, coaches(profiles(full_name)), locations(name), class_categories(default_capacity), student_class_enrolments(id, is_active)"
    )
    .order("day_of_week")
    .order("start_time")
    .limit(ROW_LIMIT);
}

export function loadCoaches() {
  return supabase.from("coaches").select("id, profiles(full_name)");
}

export function loadShadowRates() {
  return supabase
    .from("coach_rates")
    .select("coach_id, effective_from")
    .eq("role", "shadow");
}

export function loadCategories() {
  return supabase
    .from("class_categories")
    .select("id, name, default_capacity")
    .order("name");
}

export function loadLocations() {
  return supabase
    .from("locations")
    .select("id, name, address, archived_at")
    .order("sort_order")
    .order("name");
}

export function loadEnrolments() {
  return supabase
    .from("student_class_enrolments")
    .select(
      "class_id, is_active, enrolled_at, student_id, students(full_name, level_id, tenant_levels(label))"
    )
    .eq("is_active", true);
}

export function fetchLevels() {
  return supabase
    .from("tenant_levels")
    .select("id, label")
    .order("sort_order")
    .order("label");
}

export function updateStudentLevel(studentId: string, levelId: string | null) {
  return supabase.from("students").update({ level_id: levelId }).eq("id", studentId);
}

export function loadUpcomingBookings(today: string) {
  return supabase
    .from("trial_bookings")
    .select(
      "class_id, session_date, student_id, cancelled_at, students(full_name, tenant_levels(label))"
    )
    .is("cancelled_at", null)
    .gte("session_date", today);
}

export function loadShadows(classId: string) {
  return supabase
    .from("class_shadow_coaches")
    .select("id, coach_id, effective_from, effective_to")
    .eq("class_id", classId)
    .order("effective_from", { ascending: false });
}

export function countLessons(classId: string) {
  return supabase
    .from("lesson_sessions")
    .select("id", { count: "exact", head: true })
    .eq("class_id", classId);
}

export function insertClass(row: TablesInsert<"classes">) {
  return supabase.from("classes").insert(row);
}

export function updateClassMeta(
  id: string,
  fields: { category_id: string; capacity: number | null; colour: string | null }
) {
  return supabase.from("classes").update(fields).eq("id", id);
}
