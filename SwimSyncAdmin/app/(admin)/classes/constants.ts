import type { Enums } from "@/lib/database.overrides";

export const ROW_LIMIT = 1000;

export const DAYS: readonly Enums<"day_of_week">[] = [
  "monday","tuesday","wednesday","thursday","friday","saturday","sunday",
];
