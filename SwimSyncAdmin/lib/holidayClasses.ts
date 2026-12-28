export type HolidayClass = {
  id: string;
  title: string;
  starts: string;
  location: string | null;
  coach: string | null;
  can_void: boolean;
  can_restore: boolean;
};

export function readHolidayClasses(raw: unknown): HolidayClass[] {
  const invalid = new Error("Reload the holiday and choose classes again.");
  if (!Array.isArray(raw)) throw invalid;
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(row.id) ||
      seen.has(row.id) || typeof row.starts !== "string" || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d/.test(row.starts) ||
      typeof row.title !== "string" || !row.title.trim() ||
      (row.location !== null && typeof row.location !== "string") ||
      (row.coach !== null && typeof row.coach !== "string") ||
      typeof row.can_void !== "boolean" || typeof row.can_restore !== "boolean" ||
      !(row.can_void || row.can_restore)) throw invalid;
    seen.add(row.id);
  }
  return raw;
}

export function classLabel(row: HolidayClass) {
  return [row.starts.slice(0, 5), row.title, row.location, row.coach, row.id.slice(-8)].filter(Boolean).join(" · ");
}
