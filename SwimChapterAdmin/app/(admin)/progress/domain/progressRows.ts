import { formatSgDate, toSgDate, todayInSg } from "@/lib/lessonDates";
import type { CoachOverdue, Draft, OverdueRow, ReviewCard, ReviewRow } from "../types";

export const MAX_WORDS = 1000;

const WRITTEN_FOR_PEOPLE = new Set(["PU001", "42501", "23514"]);

export function saveProblem(error: { code?: string; message: string } | null): string {
  return error?.code && WRITTEN_FOR_PEOPLE.has(error.code)
    ? error.message
    : "Could not save this. Check your connection and try again.";
}

export function wordsProblem(words: string): string | null {
  const length = [...words.trim()].length;
  if (length === 0) return "Write something first.";
  return length > MAX_WORDS ? `Too long by ${length - MAX_WORDS}. The most is 1,000 characters.` : null;
}

export function dayLabel(date: string, today: string = todayInSg()): string {
  const year = date.slice(0, 4) === today.slice(0, 4) ? {} : ({ year: "numeric" } as const);
  return formatSgDate(date, { day: "numeric", month: "short", ...year });
}

export const writtenLabel = (stamp: string, today?: string): string => dayLabel(toSgDate(stamp), today);

export function coachTitle(fullName: string): string {
  const name = fullName.trim();
  if (!name) return "Coach";
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

export function lateLabel(days: number): string {
  if (days <= 0) return "Due today";
  if (days < 14) return `${days} ${days === 1 ? "day" : "days"} late`;
  return `${Math.floor(days / 7)} weeks late`;
}

export function groupByCoach(rows: readonly OverdueRow[]): CoachOverdue[] {
  const groups = new Map<string, CoachOverdue>();
  for (const row of rows) {
    const group = groups.get(row.coach_id) ?? { key: row.coach_id, coach: coachTitle(row.coach_name), rows: [] };
    group.rows.push(row);
    groups.set(row.coach_id, group);
  }
  return [...groups.values()];
}

function stateOf(row: ReviewRow, draft: Draft | undefined): ReviewCard["state"] {
  if (!draft) return "open";
  if (draft.row.student_id !== row.student_id) return "moved";
  return draft.row.update_version === row.update_version ? "open" : "changed";
}

export function reviewCards(queue: readonly ReviewRow[], drafts: Record<string, Draft>): ReviewCard[] {
  const waiting = new Set(queue.map((row) => row.update_id));
  const open = queue.map((row): ReviewCard => {
    const draft = drafts[row.update_id];
    return { id: row.update_id, row, words: draft?.words ?? row.words, state: stateOf(row, draft) };
  });
  const gone = Object.values(drafts)
    .filter((draft) => !waiting.has(draft.row.update_id))
    .map((draft): ReviewCard => ({ id: draft.row.update_id, row: draft.row, words: draft.words, state: "gone" }));
  return [...open, ...gone].sort((a, b) => Date.parse(a.row.written_at) - Date.parse(b.row.written_at));
}
