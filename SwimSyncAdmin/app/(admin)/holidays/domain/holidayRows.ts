
export function buildVoidCounts(
  rows: { lesson_sessions: { session_date: string } | null }[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const d = row.lesson_sessions?.session_date;
    if (d) counts[d] = (counts[d] ?? 0) + 1;
  }
  return counts;
}

export function clampExtDays(next: number): number {
  return Math.min(90, Math.max(0, Math.trunc(next)));
}
