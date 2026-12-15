import { supabase } from "@/lib/supabase";
import type { SessionCoachRow } from "@/lib/sessionRoster";

type PickerData = Awaited<ReturnType<typeof loadPickerData>>;
type ClassSelected = PickerData["classRows"][number];
type CoachEmbedSelected = NonNullable<ClassSelected["coaches"]>;
type ProfileSelected = NonNullable<CoachEmbedSelected["profiles"]>;
type CoachEmbed = Omit<CoachEmbedSelected, "profiles"> & {
  profiles: ProfileSelected | ProfileSelected[] | null;
};
export type PickerClassRow = Omit<ClassSelected, "coaches"> & {
  coaches: CoachEmbed | CoachEmbed[] | null;
};
type CoachSelected = PickerData["coachRows"][number];
export type PickerCoachRow = Omit<CoachSelected, "profiles"> & {
  profiles: ProfileSelected | ProfileSelected[] | null;
};

export async function loadPickerData() {
  const [{ data: classData, error: classErr }, { data: coachData, error: coachErr }] =
    await Promise.all([
      supabase
        .from("classes")
        .select("id, title, day_of_week, is_active, coach_id, coaches(id, profiles(full_name))")
        .order("title"),
      supabase.from("coaches").select("id, profiles(full_name)"),
    ]);
  return {
    classRows: classData ?? [],
    coachRows: coachData ?? [],
    error: (classErr ?? coachErr)?.message ?? null,
  };
}

export async function loadMonthSessions(
  classId: string,
  start: string,
  end: string
): Promise<{ data: { id: string; session_date: string }[] | null; error: string | null }> {
  const { data, error } = await supabase
    .from("lesson_sessions")
    .select("id, session_date")
    .eq("class_id", classId)
    .gte("session_date", start)
    .lte("session_date", end);
  return { data: data as { id: string; session_date: string }[] | null, error: error?.message ?? null };
}

export async function loadSessionCoaches(
  sessionIds: string[]
): Promise<{ data: SessionCoachRow[] | null; error: string | null }> {
  const { data, error } = await supabase
    .from("session_coaches")
    .select("id, lesson_session_id, coach_id")
    .in("lesson_session_id", sessionIds);
  return { data: (data ?? null) as SessionCoachRow[] | null, error: error?.message ?? null };
}

export async function assignSessionCoach(
  classId: string,
  date: string,
  coachId: string
): Promise<string | null> {
  const { error } = await supabase.rpc("assign_session_coach", {
    p_class_id: classId,
    p_session_date: date,
    p_coach_id: coachId,
  });
  return error?.message ?? null;
}

export async function removeSessionCoach(rowId: string): Promise<string | null> {
  const { error } = await supabase.from("session_coaches").delete().eq("id", rowId);
  return error?.message ?? null;
}
