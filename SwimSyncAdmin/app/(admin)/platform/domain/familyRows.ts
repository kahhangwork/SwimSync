
import { ROW_LIMIT } from "../constants";
import type { FamilyStatusRow } from "../types";
import type { FamilyChildRow, FamilyMembershipRow } from "../dao/platform.repo";

export function buildFamilyRows(
  memberships: readonly FamilyMembershipRow[],
  kids: readonly FamilyChildRow[] | null
): FamilyStatusRow[] {
  return memberships.map((r) => ({
    parent_name: r.parents?.profiles?.full_name ?? "—",
    email: r.parents?.profiles?.email ?? "—",
    tenant_name: r.tenants?.display_name ?? "—",
    family_active: r.is_active,
    children: (kids ?? [])
      .filter((k) => k.parent_id === r.parent_id && k.students?.tenant_id === r.tenant_id)
      .map((k) => ({ full_name: k.students!.full_name, is_active: k.students!.is_active })),
  }));
}

export function familyMessage(count: number, kidsFailed: boolean): string | null {
  if (count === 0) return "No families matched.";
  if (count >= ROW_LIMIT) {
    return `Showing the first ${ROW_LIMIT} matches — refine your search.`;
  }
  if (kidsFailed) {
    return `Found ${count} famil${count === 1 ? "y" : "ies"}, but their children could not be loaded — try again.`;
  }
  return null;
}
