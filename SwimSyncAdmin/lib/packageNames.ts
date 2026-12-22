type Named = { name: string; lesson_count: number; validity_weeks: number; no_expiry: boolean; rate_per_lesson?: number };

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function detail(p: Named): string {
  const price = p.rate_per_lesson === undefined ? "" : ` at S$${p.rate_per_lesson.toFixed(2)}`;
  return `${p.name} · ${plural(p.lesson_count, "lesson")}${price}, ${p.no_expiry ? "no expiry" : plural(p.validity_weeks, "week")}`;
}

function rename<T extends Named>(packages: T[], label: (p: T, twins: T[]) => string): T[] {
  return packages.map((p) => {
    const twins = packages.filter((other) => other.name === p.name);
    return twins.length === 1 ? p : { ...p, name: label(p, twins) };
  });
}

export function distinctNames<T extends Named>(packages: T[]): T[] {
  return rename(rename(packages, detail), (p, twins) => `${p.name} (${twins.indexOf(p) + 1} of ${twins.length})`);
}
