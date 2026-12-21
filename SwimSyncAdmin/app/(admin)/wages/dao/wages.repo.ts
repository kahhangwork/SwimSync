import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

type CoachSelected = DataOf<typeof loadCoaches>[number];
type CoachProfile = NonNullable<CoachSelected["profiles"]>;
export type CoachSelectRow = Omit<CoachSelected, "profiles"> & {
  profiles: CoachProfile | CoachProfile[] | null;
};
export type PayoutSelectRow = DataOf<typeof loadPayouts>[number];
export type LessonSessionSelectRow = DataOf<typeof loadLessonSessions>[number];

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadProfileTenant(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
}

export function loadTenantPolicy(tenantId: string) {
  return supabase
    .from("tenants")
    .select("rain_pays_coach, wage_run_day")
    .eq("id", tenantId)
    .maybeSingle();
}

export function updateTenant(tenantId: string, patch: Record<string, unknown>) {
  return supabase.from("tenants").update(patch).eq("id", tenantId)
    .select("rain_pays_coach, wage_run_day").single();
}

function incomplete(): never {
  throw new Error("Incomplete wage details. Please try again.");
}

function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

async function readList<T>(load: () => Promise<T[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load wages." } };
  }
}

async function byParent<Row extends { id: string }, Child>(
  ids: string[],
  load: (batch: string[]) => Promise<Row[]>,
  project: (row: Row) => [string, Child],
) {
  const children = new Map<string, Child[]>();
  const seen = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const rows = await load(batch);
    for (const row of rows) {
      const [parent, child] = project(row);
      if (!batch.includes(parent) || seen.has(row.id)) incomplete();
      seen.add(row.id);
      const list = children.get(parent) ?? [];
      list.push(child);
      children.set(parent, list);
    }
  }
  return children;
}

export function loadCoaches(tid: string) {
  return readList(async () => {
    const coaches = await readTableRows((from, to) => supabase.from("coaches")
      .select("id, profiles(full_name)", { count: "exact" })
      .eq("tenant_id", tid).order("id").range(from, to), row => {
      if (row.profiles !== null && typeof row.profiles?.full_name !== "string") incomplete();
      return checkedId(row.id);
    });
    const rates = await byParent(coaches.map(row => row.id), batch =>
      readTableRows((from, to) => supabase.from("coach_rates")
        .select("id, coach_id, amount, unit_minutes, effective_from, role", { count: "exact" })
        .in("coach_id", batch).order("id").range(from, to), row => checkedId(row.id)),
    ({ coach_id, amount, unit_minutes, effective_from, role }) => {
      if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(unit_minutes) || unit_minutes <= 0 ||
        !calendarDate(effective_from) || (role !== "main" && role !== "shadow")) incomplete();
      return [coach_id, { amount, unit_minutes, effective_from, role }];
    });
    return coaches.map(row => ({ ...row, coach_rates: rates.get(row.id) ?? [] }));
  });
}

export function loadPayouts(tenantId: string, period: string) {
  return readList(async () => {
    const payouts = await readTableRows((from, to) => supabase.from("coach_payouts")
      .select("id, coach_id, gross_amount, status", { count: "exact" })
      .eq("tenant_id", tenantId).eq("period_month", period).order("id").range(from, to), row => {
      checkedId(row.coach_id);
      if (!Number.isFinite(row.gross_amount) || (row.status !== "draft" && row.status !== "paid")) incomplete();
      return checkedId(row.id);
    });
    const items = await byParent(payouts.map(row => row.id), batch =>
      readTableRows((from, to) => supabase.from("coach_payout_items")
        .select("id, payout_id, lesson_session_id, class_title, session_date, basis, minutes, amount, is_adjustment, original_period", { count: "exact" })
        .in("payout_id", batch).order("id").range(from, to), row => checkedId(row.id)),
    ({ payout_id, ...item }) => {
      checkedId(item.lesson_session_id);
      if (!calendarDate(item.session_date) || typeof item.class_title !== "string" ||
        typeof item.basis !== "string" || !item.basis.trim() || !Number.isFinite(item.amount) ||
        (item.minutes !== null && !Number.isSafeInteger(item.minutes)) || typeof item.is_adjustment !== "boolean" ||
        (item.original_period !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.original_period))) incomplete();
      return [payout_id, item];
    });
    return payouts.map(row => ({ ...row, coach_payout_items: items.get(row.id) ?? [] }));
  });
}

async function scopedRows<Row>(
  requested: string[],
  load: (batch: string[]) => Promise<Row[]>,
  scopeKey: (row: Row) => string,
) {
  const ids = [...new Set(requested.map(checkedId))];
  const all: Row[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const rows = await load(batch);
    for (const row of rows) {
      if (!batch.includes(scopeKey(row))) incomplete();
      all.push(row);
    }
  }
  return all;
}

export function loadSessionCoaches(tenantId: string, sessionIds: string[]) {
  return readList(() => scopedRows(sessionIds, batch =>
    readTableRows((from, to) => supabase.from("session_coaches")
      .select("lesson_session_id, coach_id", { count: "exact" }).eq("tenant_id", tenantId)
      .in("lesson_session_id", batch).order("lesson_session_id").range(from, to), row => {
      checkedId(row.coach_id);
      return checkedId(row.lesson_session_id);
    }), row => row.lesson_session_id));
}

export function loadClassShadowCoaches(tenantId: string, classIds: string[]) {
  return readList(async () => {
    const rows = await scopedRows(classIds, batch =>
      readTableRows((from, to) => supabase.from("class_shadow_coaches")
        .select("id, class_id, coach_id, effective_from, effective_to", { count: "exact" })
        .eq("tenant_id", tenantId).in("class_id", batch).order("id").range(from, to), row => {
        checkedId(row.coach_id);
        if (!calendarDate(row.effective_from) || (row.effective_to !== null &&
          (!calendarDate(row.effective_to) || row.effective_to < row.effective_from))) incomplete();
        return checkedId(row.id);
      }), row => row.class_id);
    if (new Set(rows.map(row => row.id)).size !== rows.length) incomplete();
    return rows.map(({ class_id, coach_id, effective_from, effective_to }) =>
      ({ class_id, coach_id, effective_from, effective_to }));
  });
}

export function loadSessionCoachAbsences(tenantId: string, sessionIds: string[]) {
  return readList(() => scopedRows(sessionIds, batch =>
    readTableRows((from, to) => supabase.from("session_coach_absences")
      .select("lesson_session_id, coach_id", { count: "exact" }).eq("tenant_id", tenantId)
      .in("lesson_session_id", batch).order("lesson_session_id").order("coach_id").range(from, to),
    row => checkedId(row.lesson_session_id) + ":" + checkedId(row.coach_id)), row => row.lesson_session_id));
}

export function loadLessonSessions(sessionIds: string[]) {
  return readList(async () => {
    const lessons = await scopedRows(sessionIds, batch =>
      readTableRows((from, to) => supabase.from("lesson_sessions")
        .select("id, class_id, session_date", { count: "exact" })
        .in("id", batch).order("id").range(from, to), row => {
        checkedId(row.class_id);
        if (!calendarDate(row.session_date)) incomplete();
        return checkedId(row.id);
      }), row => row.id);
    if (lessons.length !== new Set(sessionIds).size) incomplete();
    return lessons;
  });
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
