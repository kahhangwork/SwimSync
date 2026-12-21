import { supabase } from "@/lib/supabase";
import { ilikeContains, orIlike } from "@/lib/tableSearch";
import { readTableRows } from "@/lib/readTableRows";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type FamilyMembershipRow = RlsNullable<DataOf<typeof searchFamilyMemberships>[number], "tenants">;
export type FamilyChildRow = RlsNullable<DataOf<typeof childrenOfParents>[number], "students">;

export function currentUser() {
  return supabase.auth.getUser();
}

export function profileRole(userId: string) {
  return supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
}

export function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) {
    throw new Error("Incomplete platform details.");
  }
  return value;
}

export async function readPlatformList<Row>(load: () => Promise<Row[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load the complete list." } };
  }
}

export function scopedRows<Row>(
  requested: string[],
  load: (batch: string[]) => Promise<Row[]>,
  key: (row: Row) => string,
) {
  return readPlatformList(async () => {
    const ids = [...new Set(requested)];
    const all: Row[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const rows = await load(batch);
      for (const row of rows) {
        if (!batch.includes(checkedId(key(row)))) throw new Error("Unexpected platform result.");
        all.push(row);
      }
    }
    return all;
  });
}

export function childrenOfParents(parentIds: string[]) {
  const ids = parentIds.length ? parentIds : ["00000000-0000-0000-0000-000000000000"];
  return scopedRows(ids, async batch => {
    const rows = await readTableRows((from, to) => supabase.from("parent_students")
      .select("parent_id, student_id, students(full_name, is_active, tenant_id)", { count: "exact" })
      .in("parent_id", batch).order("parent_id").order("student_id").range(from, to),
    row => checkedId(row.parent_id) + ":" + checkedId(row.student_id));
    return rows.map(({ parent_id, students }) => ({ parent_id, students }));
  }, row => row.parent_id);
}

export function searchFamilyMemberships(term: string) {
  return readPlatformList(() => readTableRows((from, to) => supabase.from("parent_tenants")
    .select(
      "parent_id, tenant_id, is_active, tenants(display_name), parents!inner(profile_id, profiles!inner(full_name, email))",
      { count: "exact" },
    )
    .or(orIlike(["full_name", "email"], term), { referencedTable: "parents.profiles" })
    .order("parent_id").order("tenant_id").range(from, to),
  row => checkedId(row.parent_id) + ":" + checkedId(row.tenant_id)));
}

export function searchStudents(term: string) {
  return readPlatformList(() => readTableRows((from, to) => supabase.from("students")
    .select("id, full_name, tenant_id, assignment_status, is_active", { count: "exact" })
    .ilike("full_name", ilikeContains(term)).order("full_name").order("id").range(from, to), row => {
    checkedId(row.tenant_id);
    if (typeof row.is_active !== "boolean" || typeof row.full_name !== "string" ||
      !["assigned", "unassigned"].includes(row.assignment_status)) throw new Error("Incomplete student details.");
    return checkedId(row.id);
  }));
}

export function parentLinksForStudent(studentId: string) {
  return readPlatformList(() => readTableRows((from, to) => supabase.from("parent_students")
    .select("parent_id", { count: "exact" }).eq("student_id", studentId)
    .order("parent_id").range(from, to), row => checkedId(row.parent_id)));
}

export function activeClassesForStudent(studentId: string) {
  return readPlatformList(() => readTableRows((from, to) => supabase.from("student_class_enrolments")
    .select("id, classes(title)", { count: "exact" })
    .eq("student_id", studentId).eq("is_active", true)
    .order("id").range(from, to), row => checkedId(row.id)));
}

export function parentsWithAnotherChildAt(
  tenantId: string,
  parentIds: string[],
  movingStudentId: string
) {
  return scopedRows(parentIds, batch =>
    readTableRows((from, to) => supabase.from("parent_students")
      .select("parent_id, students!inner(id)", { count: "exact" })
      .in("parent_id", batch)
      .neq("student_id", movingStudentId)
      .eq("students.tenant_id", tenantId)
      .eq("students.is_active", true)
      .order("parent_id").order("student_id").range(from, to), row => {
      if (row.students?.id === movingStudentId) throw new Error("Unexpected child in move check.");
      return checkedId(row.parent_id) + ":" + checkedId(row.students?.id);
    }), row => row.parent_id);
}

export function familyCreditAt(tenantId: string, parentIds: string[]) {
  return scopedRows(parentIds, batch =>
    readTableRows((from, to) => supabase.from("parent_tenant_balances")
      .select("parent_id, credit_balance", { count: "exact" })
      .eq("tenant_id", tenantId).in("parent_id", batch).order("parent_id").range(from, to), row => {
      if (!Number.isFinite(row.credit_balance)) throw new Error("Incomplete family credit.");
      return checkedId(row.parent_id);
    }), row => row.parent_id);
}
