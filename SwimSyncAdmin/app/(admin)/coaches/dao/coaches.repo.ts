import { displayPhone } from "@/lib/contactPhone";
import type { DataOf, Rpc } from "@/lib/database.overrides";
import { can, permissionsFromRows } from "@/lib/permissions";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { CoachColumn, CoachQuery, CoachRow } from "../types";
import { hasImpactId, isLessonDate } from "../impactFields";

function incomplete(): never {
  throw new Error("Incomplete coach response");
}

function timestamp(value: string | null) {
  if (value === null) return true;
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  return !!match && isLessonDate(match[1]) && Number.isFinite(Date.parse(value));
}

async function read<Row>(query: CoachQuery, column: CoachColumn | "") {
  const args = { p_query: query, p_column: column } satisfies Required<Rpc<"coach_table">["Args"]>;
  const { data, error } = await supabase.rpc("coach_table", args);
  if (error) throw Object.assign(new Error(error.message || "Could not load coaches."), { code: error.code });
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) ||
    (column !== "classes" && page.total > page.scopeTotal)) incomplete();
  return page;
}

export async function fetchCoachPage(query: CoachQuery) {
  const page = await read<CoachRow>(query, "");
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !hasImpactId(row.id) || seen.has(row.id) || !hasImpactId(row.profile_id) ||
      typeof row.full_name !== "string" || typeof row.email !== "string" ||
      (row.phone !== null && typeof row.phone !== "string") ||
      !Array.isArray(row.class_titles) || row.class_titles.some(title => typeof title !== "string") ||
      !timestamp(row.disabled_at)) incomplete();
    seen.add(row.id);
  }
  return page;
}

function validChoice(column: CoachColumn, value: string | null) {
  if (value === null) return column === "classes" || column === "phone" || column === "email";
  if (typeof value !== "string") return false;
  switch (column) {
    case "classes":
    case "full_name": return hasImpactId(value);
    case "status": return value === "active" || value === "disabled";
    case "phone":
    case "email": return true;
  }
}

export async function fetchCoachChoices(query: CoachQuery, column: CoachColumn) {
  const page = await read<TableChoice>(query, column);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || seen.has(row.value) || !validChoice(column, row.value)) incomplete();
    seen.add(row.value);
    if (column === "phone" && row.value !== null && row.label === row.value) {
      const formatted = displayPhone(row.value);
      row.label = row.value.startsWith("+") && !/\s/.test(row.value) ? formatted : row.value;
    }
  }
  return page;
}

type SessionSelected = NonNullable<DataOf<typeof loadSessionCoaches>[number]["lesson_sessions"]>;
type ClassSelected = NonNullable<SessionSelected["classes"]>;
type SessionEmbed = Omit<SessionSelected, "classes"> & {
  classes: ClassSelected | ClassSelected[] | null;
};
export type SessionCoachRow = { lesson_sessions: SessionEmbed | SessionEmbed[] | null };

async function readImpact<Row extends { id: string }>(
  ids: string[],
  load: (batch: string[], from: number, to: number) => PromiseLike<{
    data: Row[] | null;
    error: { message: string } | null;
    count: number | null;
  }>,
  missing: string,
  valid?: (row: Row, batch: ReadonlySet<string>) => boolean,
) {
  const unique = [...new Set(ids)];
  const data: Row[] = [];
  const size = 100;
  try {
    for (let i = 0; i < unique.length; i += size) {
      const batch = unique.slice(i, i + size);
      const rows = await readTableRows((from, to) => load(batch, from, to), row => row.id);
      const scope = new Set(batch);
      for (const row of rows) {
        if (!hasImpactId(row.id) || (valid && !valid(row, scope))) throw new Error(missing);
        data.push(row);
      }
    }
    return { data, error: null };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error : new Error("Could not load coach impact") };
  }
}

export function loadSessionCoaches(coachId: string) {
  return readImpact([coachId], (_, from, to) => supabase
    .from("session_coaches")
    .select("id, lesson_sessions(id, class_id, session_date, classes(title))", { count: "exact" })
    .eq("coach_id", coachId)
    .order("id").range(from, to), "Lesson details are missing.");
}

export function loadEnrolments(classIds: string[]) {
  return readImpact(classIds, (batch, from, to) => supabase
    .from("student_class_enrolments")
    .select("id, class_id, student_id, is_active, enrolled_at, unenrolled_at", { count: "exact" })
    .in("class_id", batch)
    .order("id").range(from, to),
    "Enrolment details are missing.",
    (row, scope) => scope.has(row.class_id) && hasImpactId(row.student_id) &&
      typeof row.is_active === "boolean" && row.enrolled_at !== null &&
      timestamp(row.enrolled_at) && timestamp(row.unenrolled_at));
}

export function loadAttendance(sessionIds: string[]) {
  return readImpact(sessionIds, (batch, from, to) => supabase
    .from("attendance")
    .select("id, lesson_session_id, student_id", { count: "exact" })
    .in("lesson_session_id", batch)
    .order("id").range(from, to),
    "Attendance details are missing.",
    (row, scope) => scope.has(row.lesson_session_id) && hasImpactId(row.student_id));
}

export type CoachRateRow = NonNullable<Awaited<ReturnType<typeof loadCoachRates>>["data"]>[number];

export function loadCoachRates(coachIds: string[]) {
  return readImpact(coachIds, (batch, from, to) => supabase
    .from("coach_rates")
    .select("id, coach_id, amount, unit_minutes, effective_from, role", { count: "exact" })
    .in("coach_id", batch)
    .order("id").range(from, to),
    "Incomplete wage details. Please try again.",
    (row, scope) => scope.has(row.coach_id) && Number.isFinite(row.amount) && row.amount >= 0 &&
      Number.isSafeInteger(row.unit_minutes) && row.unit_minutes > 0 && isLessonDate(row.effective_from) &&
      (row.role === "main" || row.role === "shadow"));
}

export async function canStillViewPay(tenantId: string) {
  const { data, error } = await supabase.rpc("my_admin_permissions", { p_tenant: tenantId });
  return !error && can(permissionsFromRows(data), "wages", "view");
}

export type CoachRateInsert = {
  coach_id: string;
  amount: number;
  unit_minutes: number;
  effective_from: string;
  role: "main" | "shadow";
};
export function insertCoachRate(row: CoachRateInsert) {
  return supabase.from("coach_rates").insert(row);
}

async function loadBookings(table: "trial_bookings" | "makeup_bookings", classIds: string[], dates: string[]) {
  const requested = new Set(dates);
  const sorted = [...requested].sort();
  const result = await readImpact(sorted.length ? classIds : [], (batch, from, to) => {
    const query = supabase.from(table)
      .select("id, class_id, student_id, session_date", { count: "exact" })
      .in("class_id", batch)
      .is("cancelled_at", null);
    const filtered = sorted.length <= 100
      ? query.in("session_date", sorted)
      : query.gte("session_date", sorted[0]).lte("session_date", sorted[sorted.length - 1]);
    return filtered.order("id").range(from, to);
  }, "Booking details are missing.",
  (row, scope) => hasImpactId(row.student_id) && scope.has(row.class_id) && isLessonDate(row.session_date));
  if (result.error) return result;
  return { data: result.data.filter(row => requested.has(row.session_date)), error: null };
}

export function loadTrials(classIds: string[], dates: string[]) {
  return loadBookings("trial_bookings", classIds, dates);
}

export function loadMakeups(classIds: string[], dates: string[]) {
  return loadBookings("makeup_bookings", classIds, dates);
}
