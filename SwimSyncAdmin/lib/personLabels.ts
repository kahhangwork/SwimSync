export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function repeated<T extends { id: string }>(people: readonly T[], key: (person: T) => string) {
  const ids = new Map<string, Set<string>>();
  for (const person of people) {
    const set = ids.get(key(person)) ?? new Set<string>();
    set.add(person.id);
    ids.set(key(person), set);
  }
  return (person: T) => (ids.get(key(person))?.size ?? 0) > 1;
}

export type LabelledPerson = { id: string; name: string; email?: string | null };

export const coachLabels = (coaches: readonly { id: string; full_name: string; email?: string | null }[]) =>
  personLabels(coaches.map((c) => ({ id: c.id, name: c.full_name, email: c.email })));

export function personLabels(people: readonly LabelledPerson[]): Map<string, string> {
  const sameName = repeated(people, (p) => nameKey(p.name));
  return new Map(people.map((p) => [p.id, sameName(p) ? `${p.name.trim()} · ${p.email?.trim() || p.id}` : p.name]));
}
