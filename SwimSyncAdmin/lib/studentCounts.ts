
export function formatActiveStudents(active: number, inactive: number): string {
  const noun = active === 1 ? "student" : "students";
  return `${active} active ${noun}${inactiveNote(inactive)}`;
}

export function inactiveLabel(inactive: number): string {
  return inactive > 0 ? `${inactive} inactive` : "";
}

export function inactiveNote(inactive: number): string {
  return inactive > 0 ? ` · ${inactiveLabel(inactive)}` : "";
}

export function describeLevelRemoval(active: number, inactive: number): string {
  const total = active + inactive;
  if (total === 0) return "No students are on this level.";

  const tail =
    " will simply have no level. Nobody is removed from a class, and no history changes.";

  if (active === 0) {
    return `${inactive} inactive student${inactive === 1 ? "" : "s"}${tail}`;
  }

  if (inactive === 0) {
    return `${active} student${active === 1 ? "" : "s"}${tail}`;
  }

  return `${total} students (${inactive} of them inactive)${tail}`;
}
