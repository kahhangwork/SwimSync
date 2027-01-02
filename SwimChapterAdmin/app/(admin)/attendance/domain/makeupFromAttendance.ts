
export const MAKEUP_STATUSES = [
  "absent",
  "cancelled_rain",
  "cancelled_coach",
] as const;

export function isMakeupEligibleStatus(status: string): boolean {
  return (MAKEUP_STATUSES as readonly string[]).includes(status);
}

export function canBookMakeupFromRow(
  status: string,
  isOwnEnrolledClass: boolean,
): boolean {
  return isMakeupEligibleStatus(status) && isOwnEnrolledClass;
}

export type HostClass = { id: string; category_id: string; is_active: boolean };

export function makeupHostChoices<T extends HostClass>(
  classes: T[],
  homeClassId: string,
  ownClassIds: ReadonlySet<string>,
): T[] {
  const home = classes.find((c) => c.id === homeClassId);
  if (!home) return [];
  return classes.filter(
    (c) =>
      c.is_active && c.category_id === home.category_id && !ownClassIds.has(c.id),
  );
}
