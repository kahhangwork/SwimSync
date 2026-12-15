import type { Tone } from "@/components/ui/Tag";
import type { LessonLine } from "./domain/payoutItems";

export const LINE_LABELS: Record<LessonLine["kind"], string | null> = {
  ordinary: null,
  assigned: "Assigned to cover",
  shadow: "Shadowing",
  reassigned: "Reassigned to another coach",
  corrected: "Correction to a settled month",
};

export const LINE_TONES: Record<LessonLine["kind"], Tone> = {
  ordinary: "neutral",
  assigned: "info",
  shadow: "info",
  reassigned: "neutral",
  corrected: "info",
};
