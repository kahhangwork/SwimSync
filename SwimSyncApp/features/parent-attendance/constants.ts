import type { DbStatus, FilterOption } from "./types";

export const FILTER_OPTIONS: FilterOption[] = ["All", "Present", "Absent", "Cancelled", "Trial"];

export const STATUS_LABEL: Record<DbStatus, string> = {
  present:          "Present",
  absent:           "Absent",
  cancelled_rain:   "Cancelled (Rain)",
  cancelled_coach:  "Cancelled (Coach)",
  trial_paid:       "Trial — Paid",
  trial_free:       "Trial — Free",
  holiday:          "Public Holiday",
};

export const STATUS_ICON: Record<DbStatus, { name: string; color: string }> = {
  present:         { name: "checkmark-circle", color: "#166534" },
  absent:          { name: "close-circle",     color: "#6b6b6b" },
  cancelled_rain:  { name: "rainy",            color: "#6b6b6b" },
  cancelled_coach: { name: "ban",              color: "#6b6b6b" },
  trial_paid:      { name: "star",             color: "#1e40af" },
  trial_free:      { name: "star-outline",     color: "#1e40af" },
  holiday:         { name: "calendar",         color: "#6b6b6b" },
};
