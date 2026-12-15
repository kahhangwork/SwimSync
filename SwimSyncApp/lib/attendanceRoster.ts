
export type RosterStudent = {
  id: string;
  full_name: string;
  attendedOnly?: boolean;
  isTrial?: boolean;
  isMakeup?: boolean;
};

export function mergeRoster(
  activeStudents: readonly RosterStudent[],
  attendedStudents: readonly RosterStudent[],
  bookedStudents: readonly RosterStudent[] = [],
  makeupStudents: readonly RosterStudent[] = []
): RosterStudent[] {
  const enrolledIds = new Set(activeStudents.map((s) => s.id));
  const bookedIds = new Set(bookedStudents.map((s) => s.id));
  const makeupIds = new Set(makeupStudents.map((s) => s.id));

  const enrolledOnce = activeStudents.filter(
    (s, i, all) => all.findIndex((o) => o.id === s.id) === i
  );

  const extras = [...bookedStudents, ...makeupStudents, ...attendedStudents]
    .filter((s) => !enrolledIds.has(s.id))
    .filter((s, i, all) => all.findIndex((o) => o.id === s.id) === i)
    .map((s) => ({
      ...s,
      attendedOnly: true,
      isTrial: bookedIds.has(s.id),
      isMakeup: !bookedIds.has(s.id) && makeupIds.has(s.id),
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  return [
    ...enrolledOnce.map((s) => ({
      ...s,
      attendedOnly: false,
      isTrial: false,
      isMakeup: false,
    })),
    ...extras,
  ];
}
