
import type { FamilyStatusRow } from "../types";
import type { FamilyChildRow, FamilyMembershipRow } from "../dao/platform.repo";

export function buildFamilyRows(
  memberships: readonly FamilyMembershipRow[],
  kids: readonly FamilyChildRow[] | null
): FamilyStatusRow[] {
  const grouped = new Map<string, FamilyStatusRow["children"]>();
  for (const { parent_id, students } of kids ?? []) {
    if (!students) continue;
    const key = JSON.stringify([parent_id, students.tenant_id]);
    const children = grouped.get(key) ?? [];
    children.push({ full_name: students.full_name, is_active: students.is_active });
    grouped.set(key, children);
  }
  return memberships.map((r) => ({
    parent_id: r.parent_id,
    tenant_id: r.tenant_id,
    parent_name: r.parents?.profiles?.full_name ?? "—",
    email: r.parents?.profiles?.email ?? "—",
    tenant_name: r.tenants?.display_name ?? "—",
    family_active: r.is_active,
    children: grouped.get(JSON.stringify([r.parent_id, r.tenant_id])) ?? [],
  }));
}

export function familyMessage(count: number, kidsFailed: boolean): string | null {
  if (count === 0) return "No families matched.";
  if (kidsFailed) {
    return `Found ${count} famil${count === 1 ? "y" : "ies"}, but their children could not be loaded — try again.`;
  }
  return null;
}
