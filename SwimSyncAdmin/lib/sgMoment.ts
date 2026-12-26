import { formatSgStamp } from "./lessonDates";
import { nowMinutesInSg } from "./timeOfDay";
import { formatTime } from "./utils";

export function formatSgMoment(iso: string, includeYear = false): string {
  const minutes = nowMinutesInSg(new Date(iso));
  const time = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return `${formatSgStamp(iso, { day: "numeric", month: "short", year: includeYear ? "numeric" : undefined })}, ${formatTime(time)}`;
}
