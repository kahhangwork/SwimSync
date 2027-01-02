import { supabase } from "@/lib/supabase";
import type { Rpc } from "@/lib/database.overrides";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { Level, LevelColumn, LevelQuery, LevelSummary, Skill } from "../types";

function incomplete(): never {
  throw new Error("Incomplete level response");
}

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

async function read<Row>(query: LevelQuery, column: LevelColumn | "") {
  const args = { p_query: query, p_column: column } satisfies Required<Rpc<"level_table">["Args"]>;
  const { data, error } = await supabase.rpc("level_table", args);
  if (error) throw Object.assign(new Error(error.message || "Could not load levels."), { code: error.code });
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) ||
    (column !== "skills" && page.total > page.scopeTotal)) incomplete();
  return page;
}

function checkOrderedItem(item: Skill, seen: Set<string>) {
  if (!item || !uuid(item.id) || seen.has(item.id) || typeof item.label !== "string" ||
    !Number.isSafeInteger(item.sort_order)) incomplete();
  seen.add(item.id);
}

export async function fetchLevelPage(query: LevelQuery) {
  const page = await read<Level>(query, "") as ServerPage<Level> & { summary: LevelSummary };
  if (!Number.isSafeInteger(page.summary?.nextOrder)) incomplete();
  const levels = new Set<string>();
  const skills = new Set<string>();
  for (const row of page.rows) {
    checkOrderedItem(row, levels);
    if ((row.note !== null && typeof row.note !== "string") ||
      !Number.isSafeInteger(row.student_count) || row.student_count < 0 ||
      !Number.isSafeInteger(row.inactive_count) || row.inactive_count < 0 ||
      !Array.isArray(row.skills)) incomplete();
    for (const skill of row.skills) checkOrderedItem(skill, skills);
  }
  return page;
}

function validChoice(column: LevelColumn, value: string | null) {
  if (value === null) return column === "skills" || column === "note";
  if (typeof value !== "string") return false;
  if (column === "label" || column === "skills") return uuid(value);
  if (column === "note") return true;
  const number = Number(value);
  return Number.isSafeInteger(number) && String(number) === value &&
    (column === "sort_order" || number >= 0);
}

export async function fetchLevelChoices(query: LevelQuery, column: LevelColumn) {
  const page = await read<TableChoice>(query, column);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || seen.has(row.value) || !validChoice(column, row.value)) incomplete();
    seen.add(row.value);
  }
  return page;
}

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function profileTenant(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .single();
}

type LevelPayload = { label: string; sort_order: number; note: string | null };

export function updateLevel(id: string, payload: LevelPayload) {
  return supabase.from("tenant_levels").update(payload).eq("id", id);
}

export function insertLevel(row: LevelPayload & { tenant_id: string }) {
  return supabase.from("tenant_levels").insert(row);
}

export function deleteLevel(id: string) {
  return supabase.from("tenant_levels").delete().eq("id", id);
}

export function loadGradeScale() {
  return supabase
    .from("skill_grade_levels")
    .select("id, rank, label")
    .order("rank");
}

export function insertGrade(row: { label: string; rank: number; tenant_id: string }) {
  return supabase.from("skill_grade_levels").insert(row);
}

export function renameGrade(id: string, label: string) {
  return supabase
    .from("skill_grade_levels")
    .update({ label })
    .eq("id", id);
}

export function deleteGrade(id: string) {
  return supabase
    .from("skill_grade_levels")
    .delete()
    .eq("id", id);
}

export function insertSkill(row: { level_id: string; label: string; sort_order: number }) {
  return supabase.from("tenant_level_skills").insert(row);
}

export function deleteSkill(skill: Skill) {
  return supabase
    .from("tenant_level_skills")
    .delete()
    .eq("id", skill.id);
}

const MOVED_MEANWHILE = { error: { message: "A skill was moved or removed meanwhile" } };

export async function saveSkillOrder(skills: Skill[]) {
  const { data: saved, error: readError } = await supabase.from("tenant_level_skills")
    .select("id, sort_order").in("id", skills.map(skill => skill.id));
  if (readError) return { error: readError };
  if (!skills.every(skill => saved.some(row => row.id === skill.id && row.sort_order === skill.sort_order))) {
    return MOVED_MEANWHILE;
  }
  for (const [index, skill] of skills.entries()) {
    if (skill.sort_order === index + 1) continue;
    const { data, error } = await supabase.from("tenant_level_skills")
      .update({ sort_order: index + 1 })
      .eq("id", skill.id).eq("sort_order", skill.sort_order).select("id");
    if (error) return { error };
    if (data.length !== 1) return MOVED_MEANWHILE;
  }
  return { error: null };
}
