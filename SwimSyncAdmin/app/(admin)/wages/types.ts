import type { LessonLine, PayoutSummary } from "./domain/payoutItems";

export type CoachRow = { id: string; name: string };

export type PayoutRow = {
  id: string;
  coach_id: string;
  coach_name: string;
  gross_amount: number;
  status: "draft" | "paid";
  lines: LessonLine[];
  summary: PayoutSummary;
  grossOk: boolean;
};
