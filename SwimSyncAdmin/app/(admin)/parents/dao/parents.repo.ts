
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type FamilySelected = DataOf<typeof loadFamilies>[number];
export type FamilySelectRow = Omit<FamilySelected, "parents"> & {
  parents: RlsNullable<NonNullable<FamilySelected["parents"]>, "profiles"> | null;
};
export type FamilyProfile = NonNullable<NonNullable<FamilySelectRow["parents"]>["profiles"]>;
export type KidSelectRow = RlsNullable<DataOf<typeof loadKids>[number], "students">;

export function loadFamilies() {
  return supabase
    .from("parent_tenants")
    .select(
      "parent_id, tenant_id, is_active, inactivated_at, parents(profiles(full_name, email, phone))"
    );
}

export function loadKids(parentIds: string[]) {
  return supabase
    .from("parent_students")
    .select("parent_id, students(id, full_name, is_active, tenant_id)")
    .in(
      "parent_id",
      parentIds.length ? parentIds : ["00000000-0000-0000-0000-000000000000"]
    );
}
