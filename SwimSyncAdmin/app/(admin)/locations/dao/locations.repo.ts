import { supabase } from "@/lib/supabase";
import type { Rpc } from "@/lib/database.overrides";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { Location, LocationColumn, LocationQuery, LocationSummary } from "../types";

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadProfileTenantId(userId: string) {
  return supabase.from("profiles").select("tenant_id").eq("id", userId).single();
}

function incomplete(): never {
  throw new Error("Incomplete location response");
}

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

async function read<Row>(query: LocationQuery, column: LocationColumn | "") {
  const args = { p_query: query, p_column: column } satisfies Required<Rpc<"location_table">["Args"]>;
  const { data, error } = await supabase.rpc("location_table", args);
  if (error) throw Object.assign(new Error(error.message?.trim() || "Could not load locations."), { code: error.code });
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) || page.total > page.scopeTotal) incomplete();
  return page;
}

export async function fetchLocationPage(query: LocationQuery) {
  const page = await read<Location>(query, "") as ServerPage<Location> & { summary: LocationSummary };
  if (!Number.isSafeInteger(page.summary?.nextOrder)) incomplete();
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || seen.has(row.id) || typeof row.name !== "string" ||
      (row.address !== null && typeof row.address !== "string") ||
      (row.notes !== null && typeof row.notes !== "string") ||
      !Number.isSafeInteger(row.sort_order) ||
      !Number.isSafeInteger(row.active_class_count) || row.active_class_count < 0 ||
      !Number.isSafeInteger(row.retired_class_count) || row.retired_class_count < 0) incomplete();
    seen.add(row.id);
  }
  return page;
}

function validChoice(column: LocationColumn, value: string | null) {
  if (value === null) return column === "address" || column === "notes";
  if (typeof value !== "string") return false;
  if (column === "name") return uuid(value);
  if (column === "address" || column === "notes") return true;
  const number = Number(value);
  return Number.isSafeInteger(number) && String(number) === value &&
    (column === "sort_order" || number >= 0);
}

export async function fetchLocationChoices(query: LocationQuery, column: LocationColumn) {
  const page = await read<TableChoice>(query, column);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || seen.has(row.value) || !validChoice(column, row.value)) incomplete();
    seen.add(row.value);
  }
  return page;
}

type LocationPayload = {
  name: string;
  address: string | null;
  notes: string | null;
  sort_order: number;
  updated_at: string;
};

export function updateLocation(id: string, payload: LocationPayload) {
  return supabase.from("locations").update(payload).eq("id", id);
}

export function insertLocation(
  payload: LocationPayload,
  tenantId: string
) {
  return supabase.from("locations").insert({
    ...payload,
    tenant_id: tenantId,
  });
}

export function archiveLocation(id: string) {
  return supabase
    .from("locations")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
}
