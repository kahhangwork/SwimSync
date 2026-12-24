import { readTableRows } from "@/lib/readTableRows";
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

function failure(cause: unknown) {
  return (cause instanceof Error && cause.message.trim()) || "Could not load the complete substitute list.";
}

function checkedId(id: string) {
  if (typeof id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) throw new Error("Invalid roster identifier.");
  return id;
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function currentTenant() {
  const { data: tenant, error } = await supabase.rpc("current_tenant_id");
  if (error || !tenant) throw new Error(error?.message || "Could not load your business.");
  return tenant;
}

export async function loadPickerData() {
  try {
    const tenant = await currentTenant();
    const [classRows, coachRows] = await Promise.all([
      readTableRows((from, to) => supabase
        .from("classes")
        .select("id, title, day_of_week, start_time, is_active, coach_id, coaches(id, profiles(full_name))", { count: "exact" })
        .eq("tenant_id", tenant)
        .order("title").order("id").range(from, to), row => checkedId(row.id)),
      readTableRows((from, to) => supabase
        .from("coaches")
        .select("id, disabled_at, profiles(full_name)", { count: "exact" })
        .eq("tenant_id", tenant)
        .order("id").range(from, to), row => checkedId(row.id)),
    ]);
    for (const row of classRows) {
      checkedId(row.coach_id);
      if (typeof row.title !== "string" || typeof row.is_active !== "boolean" || typeof row.start_time !== "string" ||
        !DAYS.includes(row.day_of_week)) {
        throw new Error("Incomplete class details.");
      }
    }
    return { classRows, coachRows, error: null };
  } catch (cause) {
    return { classRows: [], coachRows: [], error: failure(cause) };
  }
}

export async function loadMonthSessions(
  classId: string,
  start: string,
  end: string
): Promise<{ data: { id: string; session_date: string }[] | null; error: string | null }> {
  try {
    const data = await readTableRows((from, to) => supabase
      .from("lesson_sessions")
      .select("id, session_date", { count: "exact" })
      .eq("class_id", classId)
      .gte("session_date", start)
      .lte("session_date", end)
      .order("id").range(from, to), row => checkedId(row.id));
    const dates = new Set<string>();
    for (const { session_date: date } of data) {
      if (!DATE.test(date) || date < start || date > end || dates.has(date)) {
        throw new Error("Incomplete lesson dates.");
      }
      dates.add(date);
    }
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: failure(cause) };
  }
}

export async function loadSessionCoaches(
  sessionIds: string[]
): Promise<{ data: SessionCoachRow[] | null; error: string | null }> {
  if (!sessionIds.length) return { data: [], error: null };
  try {
    const data = await readTableRows((from, to) => supabase
      .from("session_coaches")
      .select("id, lesson_session_id, coach_id", { count: "exact" })
      .in("lesson_session_id", sessionIds)
      .order("id").range(from, to), row => checkedId(row.id));
    const remaining = new Set(sessionIds);
    for (const row of data) {
      checkedId(row.coach_id);
      if (!remaining.delete(row.lesson_session_id)) throw new Error("Incomplete coach assignments.");
    }
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: failure(cause) };
  }
}

export type CoveredSessionRow = NonNullable<Awaited<ReturnType<typeof loadCoveredSessions>>["data"]>[number];
export type CoachTermRow = NonNullable<Awaited<ReturnType<typeof loadCoachTerms>>["data"]>[number];

export async function loadCoveredSessions(start: string, end: string) {
  try {
    const tenant = await currentTenant();
    const data = await readTableRows((from, to) => supabase
      .from("lesson_sessions")
      .select("id, class_id, session_date, cancelled_at, classes!inner(title, colour, day_of_week), session_coaches!inner(coach_id)", { count: "exact" })
      .eq("classes.tenant_id", tenant)
      .gte("session_date", start)
      .lte("session_date", end)
      .order("id").range(from, to), row => checkedId(row.id));
    for (const { class_id, session_date: date, cancelled_at, classes, session_coaches } of data) {
      checkedId(class_id);
      checkedId(session_coaches?.coach_id);
      if (!DATE.test(date) || date < start || date > end || cancelled_at === undefined ||
        typeof classes?.title !== "string" || !DAYS.includes(classes.day_of_week)) {
        throw new Error("Incomplete covered lessons.");
      }
    }
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: failure(cause) };
  }
}

export async function loadCoachTerms(classId?: string) {
  try {
    const data = await readTableRows((from, to) => supabase
      .rpc("class_coach_terms", { p_class_ids: classId ? [classId] : null }, { count: "exact" })
      .order("class_id").order("effective_from").range(from, to), row => `${checkedId(row.class_id)}:${row.effective_from}`);
    for (const row of data) {
      checkedId(row.paid_coach_id);
      if (!DATE.test(row.effective_from)) throw new Error("Incomplete class coaches.");
    }
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: failure(cause) };
  }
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
