import type { SearchQuery } from "@/lib/tableQuery";

export type AuditRow = {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value: unknown;
  new_value: unknown;
};

export type HistoryColumn = "created_at" | "actor" | "what" | "change";
export type HistoryQuery = SearchQuery<HistoryColumn, HistoryColumn, "all">;
export type HistoryScope = { entityFilter: string; dateFrom: string; dateTo: string };
