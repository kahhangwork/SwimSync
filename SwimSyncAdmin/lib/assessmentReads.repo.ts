import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";

export function incomplete(): never {
  throw new Error("Incomplete assessment details. Please try again.");
}

export function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

function timestamp(value: unknown) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const [, year, month, day] = match.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export async function readList<Row>(load: () => Promise<Row[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load assessments." } };
  }
}

export async function scopedRows<Row>(
  requested: string[],
  load: (batch: string[]) => Promise<Row[]>,
  key: (row: Row) => string,
) {
  const ids = [...new Set(requested.map(checkedId))];
  const all: Row[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    for (const row of await load(batch)) {
      if (!batch.includes(key(row))) incomplete();
      all.push(row);
    }
  }
  return all;
}

function orderedId(row: { id: string; label: string; sort_order: number }) {
  if (typeof row.label !== "string" || !Number.isSafeInteger(row.sort_order)) incomplete();
  return checkedId(row.id);
}

export function loadLevels() {
  return readList(async () => {
    const levels = await readTableRows((from, to) => supabase.from("tenant_levels")
      .select("id, label, sort_order", { count: "exact" })
      .order("sort_order").order("id").range(from, to), row => orderedId(row));
    const skills = await scopedRows(levels.map(level => level.id), batch =>
      readTableRows((from, to) => supabase.from("tenant_level_skills")
        .select("id, level_id, label, sort_order", { count: "exact" })
        .in("level_id", batch).order("sort_order").order("id").range(from, to),
      row => orderedId(row)), row => row.level_id);
    const seen = new Set<string>();
    const byLevel = new Map<string, Omit<typeof skills[number], "level_id">[]>();
    for (const { level_id, ...skill } of skills) {
      if (seen.has(skill.id)) incomplete();
      seen.add(skill.id);
      const list = byLevel.get(level_id) ?? [];
      list.push(skill);
      byLevel.set(level_id, list);
    }
    return levels.map(level => ({ ...level, tenant_level_skills: byLevel.get(level.id) ?? [] }));
  });
}

export function loadGradeScale() {
  return readList(() => readTableRows((from, to) => supabase.from("skill_grade_levels")
    .select("id, rank, label", { count: "exact" }).order("rank").order("id").range(from, to), row => {
    if (!Number.isSafeInteger(row.rank) || typeof row.label !== "string") incomplete();
    return checkedId(row.id);
  }));
}

export function loadProgress(studentIds: string[]) {
  return readList(() => scopedRows(studentIds, batch =>
    readTableRows((from, to) => supabase.from("student_skill_progress")
      .select("student_id, skill_id, grade_level_id, graded_at", { count: "exact" })
      .in("student_id", batch).order("student_id").order("skill_id").range(from, to), row => {
      checkedId(row.grade_level_id);
      if (!timestamp(row.graded_at)) incomplete();
      return checkedId(row.student_id) + ":" + checkedId(row.skill_id);
    }), row => row.student_id));
}
