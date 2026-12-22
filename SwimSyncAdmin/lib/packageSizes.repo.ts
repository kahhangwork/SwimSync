import type { PackageSize } from "./packageSizes";
import { readTableRows } from "./readTableRows";
import { supabase } from "./supabase";

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function incomplete(): never {
  throw new Error("Incomplete package sizes.");
}

export async function readPackageSizes(parentIds: string[]): Promise<PackageSize[]> {
  const [balances, terms] = await Promise.all([
    readTableRows((from, to) => supabase.rpc("package_live_balances", {}, { count: "exact" })
      .in("parent_id", parentIds).order("parent_package_id").range(from, to), (row) => {
      if (!row.parent_id || !row.tenant_id || !Number.isSafeInteger(row.lesson_count) ||
        !Number.isSafeInteger(row.live_lessons_remaining) ||
        (row.expires_on !== null && !isDate(row.expires_on))) incomplete();
      return row.parent_package_id;
    }),
    readTableRows((from, to) => supabase.from("parent_packages")
      .select("id, student_id, start_date", { count: "exact" }).eq("status", "active")
      .in("parent_id", parentIds).order("id").range(from, to), (row) => row.id),
  ]);
  const termsById = new Map(terms.map((row) => [row.id, row]));
  return balances.map((row) => {
    const term = termsById.get(row.parent_package_id);
    if (!term?.start_date || !isDate(term.start_date)) incomplete();
    return {
      id: row.parent_package_id, parentId: row.parent_id, tenantId: row.tenant_id,
      studentId: term.student_id, categoryId: row.category_id,
      startsOn: term.start_date, expiresOn: row.expires_on,
      bought: row.lesson_count, left: row.live_lessons_remaining,
    };
  });
}
