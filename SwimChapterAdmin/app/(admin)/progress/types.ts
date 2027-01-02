import type { Rpc } from "@/lib/database.overrides";

export type ReviewRow = Rpc<"progress_review_queue">["Returns"][number];

type OverdueReturn = Rpc<"progress_overdue">["Returns"][number];
export type OverdueRow = Omit<OverdueReturn, "last_update_on"> & { last_update_on: string | null };

export type Draft = { row: ReviewRow; words: string };

export type ReviewCard = {
  id: string;
  row: ReviewRow;
  words: string;
  state: "open" | "changed" | "moved" | "gone";
};

export type Problem = { name: string; message: string };

export type CoachOverdue = { key: string; coach: string; rows: OverdueRow[] };

export type OverdueState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "off" }
  | { status: "ready"; coaches: CoachOverdue[]; total: number };
