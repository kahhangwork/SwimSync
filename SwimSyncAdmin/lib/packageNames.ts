type Named = { name: string; lesson_count: number; rate_per_lesson: number };

export function distinctNames<T extends Named>(packages: T[]): T[] {
  return packages.map((p) => {
    const alone = packages.filter((other) => other.name === p.name).length === 1;
    const lessons = `${p.lesson_count} lesson${p.lesson_count === 1 ? "" : "s"}`;
    return alone ? p : { ...p, name: `${p.name} · ${lessons} at S$${p.rate_per_lesson.toFixed(2)}` };
  });
}
