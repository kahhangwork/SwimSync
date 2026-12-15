
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type StudentSelected = DataOf<typeof loadUnassignedStudents>[number];
type ParentSelected = NonNullable<StudentSelected["parent_students"][number]["parents"]>;
export type UnassignedStudentRow = Omit<StudentSelected, "parent_students"> & {
  parent_students: { parents: RlsNullable<ParentSelected, "profiles"> | null }[];
};
export type CoachSelectRow = RlsNullable<DataOf<typeof loadCoaches>[number], "profiles">;
export type ClassOptionRow = DataOf<typeof loadClassesForCoach>[number];

function todaySg(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
}

export function loadUnassignedStudents() {
  return supabase
    .from("students")
    .select("id, full_name, parent_students(parents(profiles(full_name)))")
    .eq("assignment_status", "unassigned")
    .eq("is_active", true)
    .order("full_name");
}

export function loadUpcomingTrials() {
  return supabase
    .from("trial_bookings")
    .select("student_id")
    .is("cancelled_at", null)
    .gte("session_date", todaySg());
}

export function loadCoaches() {
  return supabase.from("coaches").select("id, profiles(full_name)").order("id");
}

export function loadClassesForCoach(coachId: string) {
  return supabase
    .from("classes")
    .select(
      "id, title, day_of_week, start_time, student_class_enrolments(id, is_active)"
    )
    .eq("coach_id", coachId)
    .eq("is_active", true)
    .order("day_of_week")
    .order("start_time");
}

export function loadLiveTrial(studentId: string) {
  return supabase
    .from("trial_bookings")
    .select("session_date")
    .eq("student_id", studentId)
    .is("cancelled_at", null)
    .gte("session_date", todaySg())
    .order("session_date")
    .limit(1);
}

