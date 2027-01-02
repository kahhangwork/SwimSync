import type { SearchQuery } from "@/lib/tableQuery";

export type FamilyColumn = "full_name" | "email" | "phone" | "is_active" | "payment" | "children";
export type FamilyQuery = SearchQuery<FamilyColumn, FamilyColumn, "all">;
export type FamilySummary = { canSeePayment: boolean };
export type FamilyRecord = FamilyRow & { id: string; lessons_remaining: number | null };

export type Child = { id: string; full_name: string; is_active: boolean };

export type FamilyRow = {
  parent_id: string;
  tenant_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  inactivated_at: string | null;
  children: Child[];
};
