
import type { Reader } from "./attendanceSaveError";
import { backlogWindowStart, dayOfWeekOf, type DayOfWeek } from "./lessonDates";

export type MarkableCheck =
  | { ok: true }
  | { ok: false; title: string; detail: string };

export function markableWindowStart(
  today: string,
  serverFloor?: string | null
): string {
  return backlogWindowStart(today, null, serverFloor);
}

export function checkMarkableDate(opts: {
  date: string;
  today: string;
  classDayOfWeek: DayOfWeek;
  classTitle: string;
  sessionExists: boolean;
  windowFloor?: string | null;
  reader?: Reader;
}): MarkableCheck {
  const { date, today, classDayOfWeek, classTitle, sessionExists, windowFloor } =
    opts;
  const isAdmin = opts.reader === "admin";

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      ok: false,
      title: "That date isn't valid",
      detail: "Go back to the class and pick a lesson from the list.",
    };
  }

  if (date > today) {
    return {
      ok: false,
      title: "That lesson hasn't happened yet",
      detail:
        "Attendance can only be marked once a lesson has taken place. Come back on the day.",
    };
  }

  const floor = markableWindowStart(today, windowFloor);
  if (date < floor) {
    return {
      ok: false,
      title: "That lesson is closed",
      detail:
        `Attendance can be marked back to ${floor}. An earlier lesson sits behind ` +
        `an invoice that has already been sent, so ` +
        (isAdmin
          ? "a missed mark can't be added to it."
          : "a correction to it needs a credit note rather than a late mark. Ask your admin."),
    };
  }

  if (!sessionExists && dayOfWeekOf(date) !== classDayOfWeek) {
    return {
      ok: false,
      title: "That isn't a lesson day",
      detail:
        `${classTitle} runs on ${classDayOfWeek}, and ${date} is a ` +
        `${dayOfWeekOf(date) ?? "different day"}. If the lesson genuinely moved, ` +
        (isAdmin
          ? "add it with Extra lesson on the Classes page."
          : "your admin can schedule it as an extra lesson."),
    };
  }

  return { ok: true };
}
