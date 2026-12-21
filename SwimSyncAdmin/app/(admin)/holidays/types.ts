import type { SearchQuery } from "@/lib/tableQuery";

export type Holiday = { id: string; holiday_date: string; name: string; void_count: number };
export type HolidayColumn = "holiday_date" | "name" | "void_count";
export type HolidayQuery = SearchQuery<HolidayColumn, HolidayColumn, "all">;
