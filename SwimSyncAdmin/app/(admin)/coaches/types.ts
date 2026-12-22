import type { SearchQuery } from "@/lib/tableQuery";

export type CoachColumn = "full_name" | "email" | "phone" | "classes" | "status";
export type CoachQuery = SearchQuery<CoachColumn, CoachColumn, "all">;

export type Rate = { amount: number; unit_minutes: number; effective_from: string };
export type CoachRates = {
  rate: Rate | null;
  nextRates: Rate[];
  shadowRate: Rate | null;
  nextShadowRates: Rate[];
};
export type RateTarget = CoachRates & { id: string; name: string };

export type CoachRow = {
  id: string;
  profile_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  class_titles: string[];
  disabled_at: string | null;
};
