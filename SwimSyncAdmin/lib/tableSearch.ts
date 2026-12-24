
const likeLiteral = (term: string) => term.trim().replace(/([\\%_])/g, "\\$1");

const regexLiteral = (term: string) => term.trim().replace(/[\\^$.|?*+()[\]{}]/g, "\\$&");

const quoted = (value: string) => `"${value.replace(/(["\\])/g, "\\$1")}"`;

export function ilikeContains(term: string): string {
  return `%${likeLiteral(term)}%`;
}

export function orIlike(columns: readonly string[], term: string): string {
  const filter = term.includes("*")
    ? `imatch.${quoted(regexLiteral(term))}`
    : `ilike.${quoted(`*${likeLiteral(term)}*`)}`;
  return columns.map((c) => `${c}.${filter}`).join(",");
}
