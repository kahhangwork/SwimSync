import { supabase } from "@/lib/supabase";
import { readTableRows } from "@/lib/readTableRows";
import type { TablesInsert } from "@/lib/database.overrides";
import type { Cell, ClassType, PackageOption, TrialRate } from "../types";

async function list<Row>(load: () => Promise<Row[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message) || "Could not load the list." } };
  }
}

export function loadClassTypes(tenantId: string) {
  return list<ClassType>(async () => {
    const rows = await readTableRows((from, to) => supabase.from("class_categories")
      .select("id, name, default_capacity, default_product_id, classes(id)", { count: "exact" })
      .eq("tenant_id", tenantId).order("name").order("id").range(from, to), (row) => row.id);
    return rows.map(({ classes, ...row }) => ({ ...row, class_count: classes.length }));
  });
}

export function loadTrialRates(tenantId: string, today: string) {
  return list<TrialRate>(() => readTableRows((from, to) => supabase.from("trial_rates")
    .select("id, category_id, rate", { count: "exact" })
    .eq("tenant_id", tenantId).lte("effective_from", today)
    .order("effective_from", { ascending: false }).order("id").range(from, to), (row) => {
    if (!(row.rate > 0)) throw new Error("Incomplete trial prices.");
    return row.id;
  }));
}

export function loadPackages(tenantId: string, withPrices: boolean) {
  const read = () => withPrices
    ? supabase.from("package_products").select("id, name, category_id, is_active, lesson_count, validity_weeks, no_expiry, rate_per_lesson", { count: "exact" })
    : supabase.from("package_products").select("id, name, category_id, is_active, lesson_count, validity_weeks, no_expiry", { count: "exact" });
  return list<PackageOption>(() => readTableRows((from, to) => read()
    .eq("tenant_id", tenantId).order("name").order("id").range(from, to), (row) => row.id));
}

export function saveClassType(
  tenantId: string,
  id: string,
  column: "default_capacity" | "default_product_id",
  value: Cell,
  seen: Cell,
) {
  const query = supabase.from("class_categories").update({ [column]: value }).eq("tenant_id", tenantId).eq("id", id);
  return (seen === null ? query.is(column, null) : query.eq(column, seen)).select("id").single();
}

export function insertTrialRate(row: TablesInsert<"trial_rates">) {
  return supabase.from("trial_rates").insert(row);
}

export function insertClassType(row: { name: string; tenant_id: string }) {
  return supabase.from("class_categories").insert(row);
}

export function deleteClassType(tenantId: string, id: string) {
  return supabase.from("class_categories").delete().eq("tenant_id", tenantId).eq("id", id).select("id").single();
}
