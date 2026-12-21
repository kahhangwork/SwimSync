import type { Assert, Enums, Extends } from "./database.overrides";

export type SortDir = "asc" | "desc";

export type SortValue = string | number | boolean | null | undefined;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

export function isBlank(value: SortValue): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || trimmed === "—" || trimmed === "–";
}

export function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" || typeof b === "boolean") return Number(a) - Number(b);

  const as = String(a);
  const bs = String(b);

  if (ISO_DATE.test(as) && ISO_DATE.test(bs)) {
    return as < bs ? -1 : as > bs ? 1 : 0;
  }

  return as.localeCompare(bs, undefined, { numeric: true, sensitivity: "base" });
}

const DAY_ORDER = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const satisfies readonly Enums<"day_of_week">[];

type _CheckDays = Assert<Extends<Enums<"day_of_week">, typeof DAY_ORDER[number]>>;

export function isDayOfWeek(value: unknown): value is typeof DAY_ORDER[number] {
  return DAY_ORDER.some(day => day === value);
}

export function dayOfWeekOrder(day: string | null | undefined): number | null {
  if (!day) return null;
  const i = DAY_ORDER.indexOf(day.trim().toLowerCase() as (typeof DAY_ORDER)[number]);
  return i === -1 ? null : i;
}

export function sortRows<T>(
  rows: readonly T[],
  get: (row: T) => SortValue,
  dir: SortDir
): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((rowA, rowB) => {
    const a = get(rowA);
    const b = get(rowB);
    const aBlank = isBlank(a);
    const bBlank = isBlank(b);
    if (aBlank || bBlank) {
      if (aBlank && bBlank) return 0;
      return aBlank ? 1 : -1;
    }
    return sign * compareValues(a, b);
  });
}
