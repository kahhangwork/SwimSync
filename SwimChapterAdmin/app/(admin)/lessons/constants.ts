import type { CalendarLesson } from "@/lib/calendarLessons";
import type { Tone } from "@/components/ui/Tag";

export type ProgressTag = { text: string; tone: Tone };

export const PROGRESS_LABEL: Record<CalendarLesson["progress"], ProgressTag> = {
  upcoming: { text: "Upcoming", tone: "neutral" },
  unmarked: { text: "Not marked", tone: "danger" },
  partial: { text: "Partly marked", tone: "warning" },
  complete: { text: "Marked", tone: "success" },
  holiday: { text: "Holiday", tone: "neutral" },
  "no-students": { text: "Nobody expected", tone: "neutral" },
  cancelled: { text: "Cancelled", tone: "neutral" },
};

export const COUNTS_MARKS: readonly CalendarLesson["progress"][] = ["unmarked", "partial", "complete", "holiday"];

export const needsMarking = (progress: CalendarLesson["progress"]) => progress === "unmarked" || progress === "partial";

export function progressTag(progress: CalendarLesson["progress"], date: string, today: string): ProgressTag {
  if (progress === "unmarked" && date >= today) return { ...PROGRESS_LABEL.unmarked, tone: "warning" };
  return PROGRESS_LABEL[progress];
}
