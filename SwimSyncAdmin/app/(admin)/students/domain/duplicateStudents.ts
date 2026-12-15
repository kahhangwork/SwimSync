
export type DupStudent = {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  parentId: string | null;
  lessons: number;
  isActive: boolean;
};

export type DupPair = {
  survivor: DupStudent;
  duplicate: DupStudent;
  eitherWay: boolean;
  needsHuman: boolean;
};

export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t.length >= 2);
}

export function namesMatch(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  if (ta[0] === tb[0]) return true;
  return ta.filter((t) => tb.includes(t)).length >= 2;
}

export function findDuplicatePairs(students: DupStudent[]): DupPair[] {
  const pairs: DupPair[] = [];

  for (let i = 0; i < students.length; i++) {
    for (let j = i + 1; j < students.length; j++) {
      const a = students[i];
      const b = students[j];

      if (!a.isActive || !b.isActive) continue;
      if ((a.parentId ?? null) !== (b.parentId ?? null)) continue;
      if (!namesMatch(a.full_name, b.full_name)) continue;
      if (a.date_of_birth && b.date_of_birth && a.date_of_birth !== b.date_of_birth) {
        continue;
      }

      const needsHuman = a.lessons > 0 && b.lessons > 0;
      const eitherWay = a.lessons === 0 && b.lessons === 0;
      const survivor = b.lessons > a.lessons ? b : a;
      const duplicate = survivor === a ? b : a;

      pairs.push({ survivor, duplicate, eitherWay, needsHuman });
    }
  }

  return pairs;
}
