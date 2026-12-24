import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { QueueColumn, QueueQuery, QueueSummary, Student } from "../types";

export type CoachSelectRow = RlsNullable<DataOf<typeof loadCoaches>[number], "profiles">;
export type ClassOptionRow = DataOf<typeof loadClassesForCoach>[number];

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function incomplete(): never {
  throw new Error("Incomplete unassigned response");
}

async function read<Row>(query: QueueQuery, column: QueueColumn | "") {
  const { data, error } = await supabase.rpc("unassigned_table", { p_query: query, p_column: column });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const page = data as ServerPage<Row> & { summary: QueueSummary };
  checkServerPage(page, query.offset, query.limit);
  if (typeof page.summary?.canSeePayment !== "boolean" || page.total > page.scopeTotal ||
    !/^[a-f0-9]{64}$/.test(page.revision) ||
    (!page.summary.canSeePayment && (column === "payment" || query.sort.key === "payment" ||
      "payment" in query.filters))) incomplete();
  return page;
}

function validCoverage(label: Student["coverage"], canSeePayment: boolean) {
  if (label === null) return true;
  if (!label || !canSeePayment) return false;
  const { coverage, lessonsRemaining } = label;
  if (coverage === "ad_hoc") return lessonsRemaining === null;
  return (coverage === "package" || coverage === "mixed") && lessonsRemaining !== null &&
    Number.isSafeInteger(lessonsRemaining) && lessonsRemaining >= 0;
}

export async function fetchQueuePage(query: QueueQuery) {
  const page = await read<Student>(query, "");
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || seen.has(row.id) || typeof row.full_name !== "string" ||
      typeof row.parent_name !== "string" || !validCoverage(row.coverage, page.summary.canSeePayment)) incomplete();
    seen.add(row.id);
  }
  return page;
}

function validChoice(column: QueueColumn, value: string | null) {
  switch (column) {
    case "full_name": return uuid(value);
    case "parent_name": return value === null || uuid(value);
    case "payment": return value === null || value === "ad_hoc" || value === "package" || value === "mixed";
  }
}

export async function fetchQueueChoices(query: QueueQuery, column: QueueColumn) {
  const page = await read<TableChoice>(query, column);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || !validChoice(column, row.value) || seen.has(row.value)) incomplete();
    seen.add(row.value);
  }
  return page;
}

function todaySg(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
}

export function loadCoaches() {
  return supabase.from("coaches").select("id, profiles(full_name, email)").order("id");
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
    .select("id, class_id, session_date")
    .eq("student_id", studentId)
    .is("cancelled_at", null)
    .gte("session_date", todaySg())
    .order("session_date")
    .order("id")
    .limit(1);
}

