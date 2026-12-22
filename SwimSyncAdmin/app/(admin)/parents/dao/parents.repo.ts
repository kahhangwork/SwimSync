import { displayPhone } from "@/lib/contactPhone";
import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { FamilyColumn, FamilyQuery, FamilyRecord, FamilySummary } from "../types";

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function incomplete(): never {
  throw new Error("Incomplete family response");
}

async function read<Row>(query: FamilyQuery, column: FamilyColumn | "", showInactive: boolean) {
  const { data, error } = await supabase.rpc("parent_table", {
    p_query: query, p_column: column, p_show_inactive: showInactive,
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const page = data as ServerPage<Row> & { summary: FamilySummary };
  checkServerPage(page, query.offset, query.limit);
  if (typeof page.summary?.canSeePayment !== "boolean" || page.total > page.scopeTotal ||
    !/^[a-f0-9]{64}$/.test(page.revision) ||
    (!page.summary.canSeePayment && (column === "payment" || query.sort.key === "payment" ||
      "payment" in query.filters))) incomplete();
  return page;
}

export async function fetchFamilyPage(query: FamilyQuery, showInactive: boolean) {
  const page = await read<FamilyRecord>(query, "", showInactive);
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || row.id !== row.parent_id || seen.has(row.id) ||
      !uuid(row.tenant_id) || row.tenant_id !== page.rows[0].tenant_id ||
      typeof row.full_name !== "string" || typeof row.email !== "string" ||
      (row.phone !== null && typeof row.phone !== "string") ||
      typeof row.is_active !== "boolean" || (!showInactive && !row.is_active) ||
      (row.inactivated_at !== null && (typeof row.inactivated_at !== "string" || !Number.isFinite(Date.parse(row.inactivated_at)))) ||
      (row.lessons_remaining !== null && (!page.summary.canSeePayment ||
        !Number.isSafeInteger(row.lessons_remaining) || row.lessons_remaining < 0)) ||
      !Array.isArray(row.children) || !row.children.every(child => child && uuid(child.id) &&
        typeof child.full_name === "string" && typeof child.is_active === "boolean") ||
      new Set(row.children.map(child => child.id)).size !== row.children.length) incomplete();
    seen.add(row.id);
  }
  return page;
}

function validChoice(column: FamilyColumn, value: string | null) {
  switch (column) {
    case "full_name": return uuid(value);
    case "is_active": return value === "active" || value === "inactive";
    case "payment": return value === "ad_hoc" || (typeof value === "string" && /^\d+$/.test(value));
    case "children": {
      if (value === null) return true;
      if (typeof value !== "string" || !/^\d+:[1-9]\d*$/.test(value)) return false;
      const [active, total] = value.split(":").map(Number);
      return active <= total;
    }
    case "email":
    case "phone": return value === null || typeof value === "string";
  }
}

export async function fetchFamilyChoices(query: FamilyQuery, column: FamilyColumn, showInactive: boolean) {
  const page = await read<TableChoice>(query, column, showInactive);
  const seen = new Set<string | null>();
  const rows = page.rows.map(row => {
    if (!row || typeof row.label !== "string" || !validChoice(column, row.value) || seen.has(row.value)) incomplete();
    seen.add(row.value);
    return column === "phone" && row.value ? { ...row, label: displayPhone(row.value) } : row;
  });
  return { ...page, rows };
}

export function loadJoinCode(tenantId: string) {
  return supabase.from("tenants").select("join_code").eq("id", tenantId).single();
}
