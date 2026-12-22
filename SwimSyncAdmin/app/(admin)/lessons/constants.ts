import type { CalendarLesson } from "@/lib/calendarLessons";
import type { Tone } from "@/components/ui/Tag";

export type ProgressTag = { text: string; tone: Tone };

const NEEDS_TODAY: Partial<Record<CalendarLesson["progress"], ProgressTag>> = {
  unmarked: { text: "Not marked", tone: "warning" },
  partial: { text: "Partly marked", tone: "warning" },
};

export const PROGRESS_LABEL: Record<CalendarLesson["progress"], ProgressTag> = {
  upcoming: { text: "Upcoming", tone: "neutral" },
  unmarked: { text: "Blocks billing", tone: "danger" },
  partial: { text: "Blocks billing", tone: "danger" },
  complete: { text: "Marked", tone: "success" },
  holiday: { text: "Holiday", tone: "neutral" },
  "no-students": { text: "Nobody expected", tone: "neutral" },
  cancelled: { text: "Cancelled", tone: "neutral" },
};

export const COUNTS_MARKS: readonly CalendarLesson["progress"][] = ["unmarked", "partial", "complete", "holiday"];

export function progressTag(progress: CalendarLesson["progress"], date: string, today: string): ProgressTag {
  return (date >= today && NEEDS_TODAY[progress]) || PROGRESS_LABEL[progress];
}
