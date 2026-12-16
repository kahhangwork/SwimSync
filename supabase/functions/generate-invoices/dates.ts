
export const APP_TIMEZONE = Deno.env.get("APP_TIMEZONE") ?? "Asia/Singapore";

export function dateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function earliestEnrolmentDate(
  enrolledAts: readonly unknown[],
  timeZone: string
): string | undefined {
  return enrolledAts
    .map((t) => dateInTimeZone(new Date(String(t)), timeZone))
    .sort()[0];
}

export function dayOfMonthInTimeZone(
  now: Date = new Date(),
  timeZone: string = APP_TIMEZONE
): number {
  return Number(dateInTimeZone(now, timeZone).split("-")[2]);
}

export const DEFAULT_INVOICE_RUN_DAY = 7;

export function clampRunDay(raw: unknown): number {
  if (raw === null || raw === undefined || raw === "") {
    return DEFAULT_INVOICE_RUN_DAY;
  }
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_INVOICE_RUN_DAY;
  const day = Math.trunc(n);
  if (day < 1) return DEFAULT_INVOICE_RUN_DAY;
  return Math.min(28, day);
}

export function previousBillingMonth(
  now: Date = new Date(),
  timeZone: string = APP_TIMEZONE
): string {
  const [y, m] = dateInTimeZone(now, timeZone).split("-").map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return `${py}-${String(pm).padStart(2, "0")}`;
}


export type DayOfWeek =
  | "sunday" | "monday" | "tuesday" | "wednesday"
  | "thursday" | "friday" | "saturday";

const DAY_INDEX: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
  thursday: 4, friday: 5, saturday: 6,
};

const DAY_MS = 86_400_000;

function parseDate(date: string): number {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function expectedLessonDates(
  dayOfWeek: string,
  from: string,
  to: string
): string[] {
  const start = parseDate(from);
  const end = parseDate(to);
  if (Number.isNaN(start) || Number.isNaN(end) || start > end) return [];

  const target = DAY_INDEX[dayOfWeek];
  if (target === undefined) return [];

  const offset = (target - new Date(start).getUTCDay() + 7) % 7;
  const dates: string[] = [];
  for (let ms = start + offset * DAY_MS; ms <= end; ms += 7 * DAY_MS) {
    dates.push(formatDate(ms));
  }
  return dates;
}
