import type { FamilyRow } from "../types";

export const activeChildCount = (f: FamilyRow) =>
  f.children.filter((c) => c.is_active).length;
