import type { WritingBox } from "../types";

const MOST_WORDS = 1000;
const CHANGED_SINCE = "PU001";
const WRITTEN_FOR_PEOPLE = new Set([CHANGED_SINCE, "42501", "23514"]);

export const tooLongBy = (typed: string) => Math.max(0, [...typed].length - MOST_WORDS);

export function whyNotSaved(error: { code?: string; message: string }): { message: string; reload: boolean; refused: boolean } {
  const refused = WRITTEN_FOR_PEOPLE.has(error.code ?? "");
  return {
    message: refused ? error.message : "Could not save. Check your connection and try again.",
    reload: error.code === CHANGED_SINCE,
    refused,
  };
}

export const leaveQuestion = (maybeSent: boolean) =>
  maybeSent
    ? { title: "Leave this update?", message: "Your words may already have been sent. Leave and check the child's page?" }
    : { title: "Leave without sending?", message: "Your words are not sent. Leave without sending?" };

export function boxWords({ child, change }: WritingBox): { note: string; button: string } {
  const checked = change !== null || child.needsReview;
  return {
    note: checked
      ? `The school checks this before ${child.firstName}'s parents see it.`
      : `${child.firstName}'s parents see this straight away.`,
    button: change ? "Save changes" : checked ? "Send to the school" : "Share with parents",
  };
}
