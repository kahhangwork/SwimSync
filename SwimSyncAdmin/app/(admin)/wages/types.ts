import type { LessonLine, PayoutSummary } from "./domain/payoutItems";

export type Rate = { amount: number; unit_minutes: number; effective_from: string };

export type CoachRow = {
  id: string;
  name: string;
  rate: Rate | null;
  shadowRate: Rate | null;
};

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
