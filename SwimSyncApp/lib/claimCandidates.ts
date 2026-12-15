
import { formatSgDate, toSgDate } from "./lessonDates";

export type ClaimCandidate = {
  student_id: string;
  masked_name: string;
  match_reason:
    | "email"
    | "phone"
    | "name_dob"
    | "name_only"
    | "name_only_phone_differs"
    | string;
  last_lesson: string | null;
  class_title: string | null;
};

export function describeCandidate(c: ClaimCandidate): string {
  const when = c.last_lesson ? formatSgDate(c.last_lesson) : null;
  if (!when) return `${c.masked_name} — no lessons recorded yet`;
  return c.class_title
    ? `${c.masked_name} — ${c.class_title} on ${when}`
    : `${c.masked_name} — last lesson ${when}`;
}

export function matchReasonLabel(reason: string): string {
  switch (reason) {
    case "email":
      return "This matches the email address your coach has on file.";
    case "phone":
      return "This matches the contact number your coach has on file.";
    case "name_dob":
      return "The name and date of birth both match.";
    case "name_only":
    case "name_only_phone_differs":
      return "The name is similar.";
    default:
      return "This may be the same child.";
  }
}

export function isPendingOutcome(outcome: string): boolean {
  return outcome === "pending" || outcome === "already_pending";
}

export function waitingSince(createdAtIso: string): string {
  const d = toSgDate(createdAtIso);
  return `Waiting since ${formatSgDate(d)}`;
}
