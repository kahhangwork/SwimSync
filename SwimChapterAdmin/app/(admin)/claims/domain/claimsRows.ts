
import { formatSgDate, toSgDate } from "@/lib/lessonDates";
import type { Claim } from "../types";

export function reasonLabel(reason: string): string {
  switch (reason) {
    case "email":
      return "Their registered email matches the address recorded on this child";
    case "phone":
      return "Their registered phone matches the contact number on this child";
    case "name_dob":
      return "Name and date of birth both match";
    case "name_only":
      return "Name is similar. Verify the family’s contact details before approving.";
    case "name_only_phone_differs":
      return "⚠ Name is similar, but the contact number on this child is DIFFERENT from the parent's. Could be the child's other parent — check before approving.";
    default:
      return reason;
  }
}

export function partitionClaims(claims: Claim[]): {
  pending: Claim[];
  decided: Claim[];
} {
  return {
    pending: claims.filter((c) => c.status === "pending"),
    decided: claims.filter((c) => c.status !== "pending"),
  };
}

export function contestedStudentIds(pending: Claim[]): Set<string> {
  return new Set(
    pending
      .map((c) => c.student_id)
      .filter((id, i, arr) => arr.indexOf(id) !== i)
  );
}

export function claimDayLabel(stamp: string): string {
  return formatSgDate(toSgDate(stamp), { day: "numeric", month: "short" });
}
