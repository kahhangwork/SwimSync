import type { Tone } from "@/components/ui/Tag";

import type { AdminRow } from "./types";

export const STATUS_TONE: Record<NonNullable<AdminRow["status"]>, Tone> = {
  active: "success",
  invited: "info",
  deactivated: "neutral",
};
