import { supabase } from "@/lib/supabase";
import type { AuditNames, NameIds, NameTable } from "../types";

type Named = { name: string } | null;
type NameRow = { id: string } & ({ name: string } | { profiles: Named });
type Reply = { data: NameRow[] | null; error: { message: string } | null };

const BATCH = 100;

const READS: Record<NameTable, (ids: string[]) => PromiseLike<Reply>> = {
  students: (ids) => supabase.from("students").select("id, name:full_name").in("id", ids),
  classes: (ids) => supabase.from("classes").select("id, name:title").in("id", ids),
  coaches: (ids) => supabase.from("coaches").select("id, profiles(name:full_name)").in("id", ids),
  parents: (ids) => supabase.from("parents").select("id, profiles(name:full_name)").in("id", ids),
  profiles: (ids) => supabase.from("profiles").select("id, name:full_name").in("id", ids),
  tenant_levels: (ids) => supabase.from("tenant_levels").select("id, name:label").in("id", ids),
  locations: (ids) => supabase.from("locations").select("id, name").in("id", ids),
  class_categories: (ids) => supabase.from("class_categories").select("id, name").in("id", ids),
  tenant_roles: (ids) => supabase.from("tenant_roles").select("id, name").in("id", ids),
  tenants: (ids) => supabase.from("tenants").select("id, name:display_name").in("id", ids),
};

async function readBatch(table: NameTable, ids: string[]): Promise<[string, string][]> {
  const { data, error } = await READS[table](ids);
  if (error || !data) return [];
  return data.flatMap((row): [string, string][] => {
    const name = "profiles" in row ? row.profiles?.name : row.name;
    return name?.trim() ? [[row.id, name]] : [];
  });
}

async function readTable(table: NameTable, ids: string[]): Promise<[NameTable, Map<string, string>]> {
  const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH));
  const read = await Promise.allSettled(batches.map((batch) => readBatch(table, batch)));
  return [table, new Map(read.flatMap((batch) => (batch.status === "fulfilled" ? batch.value : [])))];
}

export async function fetchNames(ids: NameIds): Promise<AuditNames> {
  const tables = Object.entries(ids) as [NameTable, string[]][];
  return Object.fromEntries(await Promise.all(tables.map(([table, list]) => readTable(table, list))));
}
