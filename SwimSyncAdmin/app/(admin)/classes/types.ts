import type { SearchQuery } from "@/lib/tableQuery";
import type { Enums } from "@/lib/database.overrides";

export type ClassRow = {
  id: string;
  title: string;
  coach_id: string;
  coach_name: string;
  day_of_week: Enums<"day_of_week">;
  start_time: string;
  end_time: string;
  location_name: string;
  location_id: string;
  price_per_lesson: number | null;
  category_id: string | null;
  capacity: number | null;
  category_default_capacity: number | null;
  colour: string | null;
  student_count: number;
  is_active: boolean;
  deactivated_at: string | null;
};

export type ClassColumn = "title" | "coach_name" | "day_of_week" | "start_time" | "location_name" | "price_per_lesson" | "student_count";
export type ClassQuery = SearchQuery<ClassColumn, ClassColumn, "all">;
export type ClassRecord = ClassRow & { trial_count: number };
export type ClassSummary = { active: number; retired: number };

export type LocationOpt = { id: string; name: string; address: string | null; archived_at: string | null };

export type Coach = {
  id: string;
  full_name: string;
  email?: string | null;
  disabled?: boolean;
  shadowRateFrom: string | null | undefined;
  shadowRateUnread?: boolean;
};

export type ShadowAssignment = {
  id: string;
  coach_id: string;
  coach_name: string;
  effective_from: string;
  effective_to: string | null;
};
