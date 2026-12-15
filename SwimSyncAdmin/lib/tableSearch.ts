
export function ilikeContains(term: string): string {
  const escaped = term.trim().replace(/([\\%_])/g, "\\$1");
  return `%${escaped}%`;
}

function orValue(term: string): string {
  const escaped = term
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/([*%_])/g, "\\\\$1");
  return `"*${escaped}*"`;
}

export function orIlike(columns: readonly string[], term: string): string {
  const v = orValue(term);
  return columns.map((c) => `${c}.ilike.${v}`).join(",");
}

export type SearchFieldMatcher<T> = (row: T) => string | null | undefined;

export function matchesAnyField<T>(
  row: T,
  term: string,
  fields: readonly SearchFieldMatcher<T>[],
): boolean {
  const q = term.trim().toLowerCase();
  if (q === "") return true;
  return fields.some((f) => (f(row) ?? "").toLowerCase().includes(q));
}
