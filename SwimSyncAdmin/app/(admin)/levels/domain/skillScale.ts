
export type GradeLevel = { id: string; rank: number; label: string };

export function nextRank(scale: { rank: number }[]): number {
  return scale.reduce((hi, g) => Math.max(hi, g.rank), 0) + 1;
}

export type DeletableKind = "grade" | "skill" | "level";

export function describeDeleteError(
  err: { code?: string } | null | undefined,
  kind: DeletableKind
): string {
  if (err?.code === "23503") {
    switch (kind) {
      case "grade":
        return "A child has been graded at this level, so it can't be removed. Rename it instead — their records are kept.";
      case "skill":
        return "A child has been graded on this skill, so it can't be removed. Their records are kept.";
      case "level":
        return "A child has been graded on one of this level's skills, so it can't be removed. Their records are kept.";
    }
  }
  return `Could not remove that ${kind}. Please try again.`;
}
