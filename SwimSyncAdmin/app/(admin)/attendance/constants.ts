import { STATUS_LABELS as labels } from "@/lib/attendanceLabels";

export const STATUS_FILTERS = [
  "All","present","absent","cancelled_rain","cancelled_coach","trial_paid","trial_free","holiday",
];

export const STATUS_LABELS: Record<string, string> = labels;
