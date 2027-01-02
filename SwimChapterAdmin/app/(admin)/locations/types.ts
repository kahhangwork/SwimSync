import type { SearchQuery } from "@/lib/tableQuery";

export type LocationColumn = "sort_order" | "name" | "address" | "notes" | "active_class_count";
export type LocationQuery = SearchQuery<LocationColumn, LocationColumn, "all">;
export type LocationSummary = { nextOrder: number };

export type Location = {
  id: string;
  name: string;
  address: string | null;
  notes: string | null;
  sort_order: number;
  active_class_count: number;
  retired_class_count: number;
};
