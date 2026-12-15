
export type Certainty = "confirmed" | "unsure";

export function defaultClaimName(
  certainty: Certainty,
  claimedName: string,
  studentName: string
): string {
  return certainty === "confirmed" ? claimedName : studentName;
}

export function shouldApplyName(chosen: string, currentName: string): boolean {
  const trimmed = chosen.trim();
  return trimmed !== "" && trimmed !== currentName;
}

export function approveNotes(input: {
  studentName: string;
  parentName: string;
  othersDeclined: number;
  renameError: string | null;
}): string[] {
  const notes: string[] = [];
  if (input.othersDeclined > 0) {
    notes.push(
      `${input.studentName} is now linked to ${input.parentName}. ` +
        `${input.othersDeclined} other request on this child was declined automatically.`
    );
  }
  if (input.renameError) {
    notes.push(
      `${input.studentName} was linked to ${input.parentName}, but the name ` +
        `couldn't be changed: ${input.renameError} Rename them from the Students list.`
    );
  }
  return notes;
}
