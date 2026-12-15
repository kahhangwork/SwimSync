import type { Enums } from "@/lib/database.overrides";

export type DbStatus =
  | "present"
  | "absent"
  | "cancelled_rain"
  | "cancelled_coach"
  | "trial_paid"
  | "trial_free"
  | "holiday";

export type FilterOption = "All" | "Present" | "Absent" | "Cancelled" | "Trial";

export type AttendanceRecord = {
  id: string;
  status: DbStatus;
  session_date: string;
  class_title: string;
};

export type Child = {
  id: string;
  full_name: string;
  assignment_status: Enums<"assignment_status">;
  is_active: boolean;
};
