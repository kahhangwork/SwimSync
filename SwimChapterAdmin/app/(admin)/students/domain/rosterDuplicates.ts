
export type RosterCandidate = {
  student_id: string;
  full_name: string;
  parent_name: string | null;
  is_active: boolean;
  reason: "phone" | "name";
  last_lesson: string | null;
};

export function describeCandidate(c: RosterCandidate): string {
  const parts: string[] = [
    c.parent_name ? `claimed by ${c.parent_name}` : "unclaimed",
  ];
  if (!c.is_active) parts.push("inactive");
  if (c.last_lesson) parts.push(`last lesson ${c.last_lesson}`);
  return parts.join(" · ");
}

export function partitionCandidates(list: RosterCandidate[]): {
  strong: RosterCandidate[];
  weak: RosterCandidate[];
} {
  return {
    strong: list.filter((c) => c.reason === "phone"),
    weak: list.filter((c) => c.reason === "name"),
  };
}
