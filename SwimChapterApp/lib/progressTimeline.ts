import { fromJson, type Rpc } from "@/lib/database.overrides";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";

type Row = Rpc<"student_timeline">["Returns"][number];
type Always = "entry_key" | "kind" | "happened_on" | "is_mine" | "can_change";
export type TimelineRow = Pick<Row, Always> & { [K in Exclude<keyof Row, Always>]: Row[K] | null };

export type UpdateStatus = "waiting" | "shared" | "not_shared" | "taken_back";

export type TimelineEntry = {
  key: string;
  look: "update" | "grade" | "up" | "level";
  when: string;
  changes: { title: string; detail: string | null }[];
  update: { id: string; version: number | null; status: UpdateStatus | null; mine: boolean; canChange: boolean; words: string } | null;
};

type GradeChange = { skill: string; from: string | null; to: string | null };

export const dayLabel = (date: string, today: string = todayInSg()): string =>
  formatSgStamp(date, { day: "numeric", month: "short", ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });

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
    if (row.kind === "update" && row.update_id && row.words) {
      const update = {
        id: row.update_id,
        version: row.update_version,
        status: row.update_status as UpdateStatus | null,
        mine: row.is_mine,
        canChange: row.can_change,
        words: row.words,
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
