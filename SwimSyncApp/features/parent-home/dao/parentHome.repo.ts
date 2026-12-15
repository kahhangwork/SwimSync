
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";
import { todayInSg } from "@/lib/lessonDates";

type Session = { id: string };

export const fetchParentHome = (session: Session) =>
  supabase
    .from("parents")
    .select(`
        id,
        parent_tenant_balances(credit_balance),
        parent_students(
          students(
            id,
            full_name,
            assignment_status,
            is_active,
            student_class_enrolments(
              is_active,
              classes(
                day_of_week,
                start_time,
                end_time,
                locations(name),
                coaches(
                  profiles(full_name)
                )
              )
            )
          )
        )
      `)
    .eq("profile_id", session.id)
    .single();

export const fetchUpcomingTrials = (ids: string[]) =>
  supabase
    .from("trial_bookings")
    .select("student_id, session_date, classes(title)")
    .in("student_id", ids)
    .is("cancelled_at", null)
    .gte("session_date", todayInSg())
    .order("session_date");

export const fetchUpcomingMakeups = (ids: string[]) =>
  supabase
    .from("makeup_bookings")
    .select(
      "student_id, session_date, classes!makeup_bookings_class_id_fkey(title)"
    )
    .in("student_id", ids)
    .is("cancelled_at", null)
    .gte("session_date", todayInSg())
    .order("session_date");

export const fetchOutstandingInvoices = (parentId: string) =>
  supabase
    .from("invoices")
    .select("net_amount")
    .eq("parent_id", parentId)
    .eq("status", "outstanding");

export const fetchOpenClaims = (parentId: string) =>
  supabase
    .from("student_claims")
    .select("id, claimed_name, status, created_at")
    .eq("parent_id", parentId)
    .in("status", ["pending", "declined"])
    .is("dismissed_at", null)
    .order("created_at", { ascending: false });

export const fetchSignupJoinCode = (session: Session) =>
  supabase
    .from("parents")
    .select("id, signup_join_code")
    .eq("profile_id", session.id)
    .single();

export const clearSignupJoinCode = (parentId: string) =>
  supabase.from("parents").update({ signup_join_code: null }).eq("id", parentId);

type HomeData = DataOf<typeof fetchParentHome>;
type HomeStudent = NonNullable<HomeData["parent_students"][number]["students"]>;
type HomeEnrolment = HomeStudent["student_class_enrolments"][number];
type HomeClass = NonNullable<HomeEnrolment["classes"]>;
export type HomeClassRow = Omit<RlsNullable<HomeClass, "locations">, "coaches"> & {
  coaches: RlsNullable<NonNullable<HomeClass["coaches"]>, "profiles"> | null;
};
export type HomeStudentRow = Omit<HomeStudent, "student_class_enrolments"> & {
  student_class_enrolments: (Omit<HomeEnrolment, "classes"> & { classes: HomeClassRow | null })[];
};
export type ParentHomeRow = Omit<HomeData, "parent_students"> & {
  parent_students: { students: HomeStudentRow | null }[];
};
export type HomeBookingRow =
  | RlsNullable<DataOf<typeof fetchUpcomingTrials>[number], "classes">
  | RlsNullable<DataOf<typeof fetchUpcomingMakeups>[number], "classes">;
export type HomeOutstandingRow = DataOf<typeof fetchOutstandingInvoices>[number];
