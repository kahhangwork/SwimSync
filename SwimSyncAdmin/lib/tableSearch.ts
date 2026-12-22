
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
