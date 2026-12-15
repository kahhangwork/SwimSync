import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type Session = { id: string };

export const fetchCoach = (session: Session) =>
  supabase
    .from("coaches")
    .select("id")
    .eq("profile_id", session.id)
    .single();

export const fetchCoachClasses = (coachId: string) =>
  supabase
    .from("classes")
    .select(`
        id,
        title,
        day_of_week,
        start_time,
        end_time,
        location_id,
        locations(name),
        price_per_lesson,
        student_class_enrolments(id, is_active)
      `)
    .eq("coach_id", coachId)
    .eq("is_active", true)
    .order("day_of_week", { ascending: true })
    .order("start_time", { ascending: true });

export type CoachClassRow = RlsNullable<DataOf<typeof fetchCoachClasses>[number], "locations">;
