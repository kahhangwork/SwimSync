
export type DayOfWeek =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

const DAY_INDEX: Record<DayOfWeek, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const DAY_MS = 86_400_000;

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function parseDate(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function todayInSg(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function toSgDate(iso: string): string {
  return todayInSg(new Date(iso));
}

const DAY_MONTH: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
};

export function formatSgDate(
  date: string,
  opts: Intl.DateTimeFormatOptions = DAY_MONTH
): string {
  const ms = parseDate(date);
  if (Number.isNaN(ms)) return date;
  return new Date(ms).toLocaleDateString("en-SG", { ...opts, timeZone: "UTC" });
}

export function formatSgStamp(
  iso: string,
  opts: Intl.DateTimeFormatOptions = DAY_MONTH
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-SG", { ...opts, timeZone: "Asia/Singapore" });
}

const DAY_NAMES: DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export function dayOfWeekOf(date: string): DayOfWeek | null {
  const ms = parseDate(date);
  if (Number.isNaN(ms)) return null;
  return DAY_NAMES[new Date(ms).getUTCDay()];
}

export function expectedLessonDates(
  dayOfWeek: DayOfWeek,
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

export function monthBounds(billingMonth: string): { start: string; end: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(billingMonth);
  if (!m) return { start: "", end: "" };
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${m[1]}-${m[2]}-01`,
    end: `${m[1]}-${m[2]}-${pad(lastDay)}`,
  };
}

export function ageFromDob(
  dob: string | null | undefined,
  today: string = todayInSg()
): number | null {
  if (!dob) return null;
  const birth = parseDate(dob);
  const now = parseDate(today);
  if (Number.isNaN(birth) || Number.isNaN(now) || birth > now) return null;

  const b = new Date(birth);
  const n = new Date(now);
  let age = n.getUTCFullYear() - b.getUTCFullYear();

  const beforeBirthdayThisYear =
    n.getUTCMonth() < b.getUTCMonth() ||
    (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate());
  if (beforeBirthdayThisYear) age -= 1;

  return age;
}

export function backlogWindowStart(
  today: string,
  earliestEnrolmentDate: string | null,
  serverFloor?: string | null
): string {
  const t = parseDate(today);
  if (Number.isNaN(t)) return earliestEnrolmentDate ?? "";

  const d = new Date(t);
  const prevMonthStart = formatDate(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)
  );

  const floor =
    serverFloor && serverFloor < prevMonthStart ? serverFloor : prevMonthStart;

  if (!earliestEnrolmentDate) return floor;
  return earliestEnrolmentDate > floor ? earliestEnrolmentDate : floor;
}

export function previousBillingMonth(today: string = todayInSg()): string {
  const t = parseDate(today);
  if (Number.isNaN(t)) return "";
  const d = new Date(t);
  return formatDate(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).slice(0, 7);
}
