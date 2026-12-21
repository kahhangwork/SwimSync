import type { SearchQuery } from "@/lib/tableQuery";

export type LevelColumn = "sort_order" | "label" | "note" | "skills" | "student_count";
export type LevelQuery = SearchQuery<LevelColumn, LevelColumn, "all">;
export type LevelSummary = { nextOrder: number };

export type Skill = { id: string; label: string; sort_order: number };

export type Level = {
  id: string;
  label: string;
  sort_order: number;
  note: string | null;
  student_count: number;
  inactive_count: number;
  skills: Skill[];
};
