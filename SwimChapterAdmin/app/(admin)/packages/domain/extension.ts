const DAY_MS = 86_400_000;
export const MAX_EXTENSION_DAYS = 365;

export type ExtendMode = "weeks" | "date";
export type ExtensionPlan = { days: number; end: string } | { error: string };

function parse(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NaN;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return format(ms) === date ? ms : NaN;
}

function format(ms: number): string {
  const d = new Date(ms);
  return [
    String(d.getUTCFullYear()).padStart(4, "0"),
    String(d.getUTCMonth() + 1).padStart(2, "0"),
    String(d.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function addDays(date: string, days: number): string {
  const ms = parse(date);
  return Number.isNaN(ms) ? "" : format(ms + days * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return (parse(to) - parse(from)) / DAY_MS;
}

export function planExtension(
  currentEnd: string | null,
  mode: ExtendMode,
  weeksText: string,
  date: string,
): ExtensionPlan {
  if (!currentEnd || Number.isNaN(parse(currentEnd))) {
    return { error: "This package has no end date to extend." };
  }
  if (mode === "weeks") {
    const weeks = Number(weeksText);
    if (!Number.isInteger(weeks) || weeks <= 0) {
      return { error: "Enter a whole number of weeks above zero." };
    }
    const days = weeks * 7;
    if (days > MAX_EXTENSION_DAYS) {
      return { error: "That is too long — 52 weeks is the most." };
    }
    return { days, end: addDays(currentEnd, days) };
  }
  const days = daysBetween(currentEnd, date);
  if (Number.isNaN(days)) return { error: "Choose the new end date." };
  if (days < 1) return { error: "The new end date must be after the current one." };
  if (days > MAX_EXTENSION_DAYS) {
    return { error: "That is too long — 365 days after the current end date is the most." };
  }
  return { days, end: date };
}
