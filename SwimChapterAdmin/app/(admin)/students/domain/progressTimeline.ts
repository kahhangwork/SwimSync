import { fromJson, type Rpc } from "@/lib/database.overrides";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";

type Row = Rpc<"student_timeline">["Returns"][number];
type Always = "entry_key" | "kind" | "happened_on" | "is_mine" | "can_change";
export type TimelineRow = Pick<Row, Always> & { [K in Exclude<keyof Row, Always>]: Row[K] | null };

type HistoryReturn = Rpc<"progress_update_history">["Returns"][number];
export type HistoryRow = Omit<HistoryReturn, "changed_by_name"> & { changed_by_name: string | null };

export type UpdateStatus = "waiting" | "shared" | "not_shared" | "taken_back";

export type ProgressUpdate = { id: string; version: number; status: UpdateStatus; words: string; original: string | null };

export type TimelineEntry = {
  key: string;
  look: "update" | "grade" | "up" | "level";
  when: string;
  changes: { title: string; detail: string | null }[];
  update: ProgressUpdate | null;
};

export type HistoryLine = { version: number; what: string; who: string; when: string; words: string | null };

type GradeChange = { skill: string; from: string | null; to: string | null };

export const MAX_WORDS = 1000;

export function wordsProblem(words: string): string | null {
  const length = [...words.trim()].length;
  if (length === 0) return "Write something first.";
  return length > MAX_WORDS ? `Too long by ${length - MAX_WORDS}. The most is 1,000 characters.` : null;
}

const WRITTEN_FOR_PEOPLE = new Set(["PU001", "42501", "23514"]);

export function saveProblem(error: { code?: string; message: string } | null): string {
  return error?.code && WRITTEN_FOR_PEOPLE.has(error.code)
    ? error.message
    : "Could not save this. Check your connection and try again.";
}

function dayLabel(date: string, today: string): string {
  const year = date.slice(0, 4) === today.slice(0, 4) ? {} : ({ year: "numeric" } as const);
  return formatSgDate(date, { day: "numeric", month: "short", ...year });
}

function coachTitle(fullName: string | null): string {
  const name = (fullName ?? "").trim();
  if (!name) return "Coach";
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

function gradeText({ from, to }: GradeChange): string {
  if (to === null) return from === null ? "Grade removed" : `Grade removed, was ${from}`;
  return from === null ? `First graded, ${to}` : `${from} to ${to}`;
}

function levelText(row: TimelineRow): { title: string; detail: string | null } {
  const from = row.from_level;
  const to = row.to_level ?? "a new level";
  const was = from ? `From ${from}` : null;
  switch (row.level_move) {
    case "up":
      return { title: `Moved up to ${to}`, detail: was };
    case "placed":
      return { title: `Started in ${to}`, detail: null };
    case "removed":
      return { title: "No level now", detail: was };
    case "level_deleted":
      return { title: "No level now", detail: from ? `${from} was deleted` : null };
    case "merge":
      return { title: row.to_level ? `Level is ${row.to_level}` : "No level now", detail: "Two records of this child were joined" };
    default:
      return { title: `Moved to ${to}`, detail: was };
  }
}

export function toTimeline(rows: readonly TimelineRow[], today: string = todayInSg()): TimelineEntry[] {
  return rows.flatMap((row): TimelineEntry[] => {
    const day = dayLabel(row.happened_on, today);
    if (row.kind === "update" && row.update_id && row.words && row.update_version !== null) {
      const update: ProgressUpdate = {
        id: row.update_id,
        version: row.update_version,
        status: row.update_status as UpdateStatus,
        words: row.words,
        original: row.original_words !== row.words ? row.original_words : null,
      };
      return [{ key: row.entry_key, look: "update", when: `${day}, ${coachTitle(row.coach_name)}`, changes: [], update }];
    }
    if (row.kind === "grades" && row.grade_changes) {
      const changes = fromJson<GradeChange[]>(row.grade_changes, "student_timeline.grade_changes");
      return [{ key: row.entry_key, look: "grade", when: `${day}, Assessment`, changes: changes.map((c) => ({ title: c.skill, detail: gradeText(c) })), update: null }];
    }
    if (row.kind !== "level") return [];
    return [{ key: row.entry_key, look: row.level_move === "up" ? "up" : "level", when: `${day}, School`, changes: [levelText(row)], update: null }];
  });
}

function whatHappened(now: HistoryRow, before: HistoryRow | undefined): string {
  const reworded = before !== undefined && before.words !== now.words;
  if (!before) return now.update_status === "shared" ? "Written and shared" : "Written";
  if (before.update_status === now.update_status) return reworded ? "Words changed" : "Saved, same words";
  if (now.update_status === "taken_back") return "Taken back";
  if (now.update_status === "not_shared") return "Not shared";
  const shared = before.update_status === "taken_back" ? "shared again" : "shared";
  return reworded ? `Words changed and ${shared}` : `${shared[0].toUpperCase()}${shared.slice(1)}`;
}

const timeLabel = (stamp: string, today: string) =>
  new Date(stamp).toLocaleString("en-SG", {
    timeZone: "Asia/Singapore", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    ...(todayInSg(new Date(stamp)).slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });

export function historyLines(rows: readonly HistoryRow[], today: string = todayInSg()): HistoryLine[] {
  return rows.map((row, i) => ({
    version: row.update_version,
    what: whatHappened(row, rows[i - 1]),
    who: row.changed_by_name ?? "Someone who has left",
    when: timeLabel(row.changed_at, today),
    words: rows[i - 1]?.words === row.words ? null : row.words,
  }));
}
