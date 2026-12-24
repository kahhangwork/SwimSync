import type { PaymentTag } from "@/lib/paymentTag";

export type SearchField = "student" | "parent";

export type StudentRow = {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  level_id: string | null;
  level_label: string | null;
  assignment_status: string;
  is_active: boolean;
  inactivated_at: string | null;
  parent_id: string | null;
  parent_name: string;
  classes: EnrolledClass[];
  class_sort_key: string | null;
  coach_name: string | null;
  lessons: number;
  paymentTag?: PaymentTag | null;
  missedInARow?: number | null;
};

export type EnrolledClass = {
  id: string;
  title: string;
  coach_name: string | null;
  day: string | null;
  start: string | null;
  start_time: string | null;
};
