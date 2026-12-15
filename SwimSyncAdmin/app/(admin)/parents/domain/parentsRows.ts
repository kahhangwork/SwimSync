
import type { FamilyRow } from "../types";
import type { FamilyProfile, FamilySelectRow, KidSelectRow } from "../dao/parents.repo";

export function toFamilyRows(rows: FamilySelectRow[], kids: KidSelectRow[]): FamilyRow[] {
  return rows.map((r) => {
    const profile: Partial<FamilyProfile> = r.parents?.profiles ?? {};
    return {
      parent_id: r.parent_id,
      tenant_id: r.tenant_id,
      full_name: profile.full_name ?? "—",
      email: profile.email ?? "—",
      phone: profile.phone ?? null,
      is_active: r.is_active,
      inactivated_at: r.inactivated_at,
      children: (kids ?? [])
        .filter(
          (k) =>
            k.parent_id === r.parent_id && k.students?.tenant_id === r.tenant_id
        )
        .map((k) => ({
          id: k.students!.id,
          full_name: k.students!.full_name,
          is_active: k.students!.is_active,
        })),
    };
  });
}

export const activeChildCount = (f: FamilyRow) =>
  f.children.filter((c) => c.is_active).length;

export function filterFamilies(
  families: FamilyRow[],
  search: string,
  showInactive: boolean
): FamilyRow[] {
  return families.filter((f) => {
    const matchSearch =
      f.full_name.toLowerCase().includes(search.toLowerCase()) ||
      f.email.toLowerCase().includes(search.toLowerCase());
    return matchSearch && (showInactive || f.is_active);
  });
}
