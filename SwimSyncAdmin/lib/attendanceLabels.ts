import type { Enums } from "./database.overrides";

export const STATUS_LABELS = {
  present: "Present",
  absent: "Absent",
  cancelled_rain: "Cancelled (Rain)",
  cancelled_coach: "Cancelled (Coach)",
  trial_paid: "Trial (Paid)",
  trial_free: "Trial (Free)",
  holiday: "Public Holiday",
} satisfies Record<Enums<"attendance_status">, string>;
