export type Period<T> = { from: string; value: T };

export function periodOn<T>(periods: readonly Period<T>[], date: string): Period<T> | null {
  let found: Period<T> | null = null;
  for (const p of periods) {
    if (p.from <= date && (!found || p.from > found.from)) found = p;
  }
  return found;
}

export function nextChange<T>(periods: readonly Period<T>[], date: string): Period<T> | null {
  const now = periodOn(periods, date);
  let next: Period<T> | null = null;
  for (const p of periods) {
    if (p.from > date && p.value !== now?.value && (!next || p.from < next.from)) next = p;
  }
  return next;
}
