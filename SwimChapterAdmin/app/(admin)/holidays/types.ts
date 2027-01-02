import type { SearchQuery } from "@/lib/tableQuery";
import type { Enums, Rpc } from "@/lib/database.overrides";

export type Holiday = { id: string; holiday_date: string; name: string; void_count: number };
export type HolidayColumn = "holiday_date" | "name" | "void_count";
export type HolidayQuery = SearchQuery<HolidayColumn, HolidayColumn, "all">;

export type CorrectionStatus = Exclude<Enums<"attendance_status">, "holiday">;
export type RecoveryCase = Omit<Rpc<"holiday_recovery_cases">["Returns"][number], "previous_status"> & {
  previous_status: Enums<"attendance_status"> | null;
};
