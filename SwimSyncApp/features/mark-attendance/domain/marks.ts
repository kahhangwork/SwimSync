import type { AttState, Informed, StudentRow } from "../types";
import { applyBulkStatus, SET_ALL_OPTIONS, type BulkState } from "@/lib/attendanceBulk";

export type Mark = "here" | "away" | "rain" | "coach" | "free" | "paid" | "ask";
export type SavedMark = Exclude<Mark, "ask">;
export type Mode = "ran" | "rain" | "coach";
export type Marks = Record<string, AttState>;

export const STATE_OF: Record<Mark, AttState> = {
  here: { top: "present", sub: null },
  away: { top: "absent", sub: null },
  rain: { top: "cancelled", sub: "rain" },
  coach: { top: "cancelled", sub: "coach" },
  free: { top: "trial", sub: "free" },
  paid: { top: "trial", sub: "paid" },
  ask: { top: "trial", sub: null },
};

export const MARK_LABEL: Record<SavedMark, string> = {
  here: "Present",
  away: "Absent",
  rain: "Rained out",
  coach: "Cancelled",
  free: "Free trial",
  paid: "Paid trial",
};

const COUNT_WORD: Record<SavedMark, string> = {
  here: "present",
  away: "absent",
  rain: "rained out",
  coach: "cancelled",
  paid: "paid trial",
  free: "free trial",
};

const COUNT_ORDER = ["here", "away", "rain", "coach", "paid", "free"] as const;

export function markOf(state: AttState | undefined): Mark | null {
  if (!state) return null;
  const hit = (Object.keys(STATE_OF) as Mark[]).find(
    (m) => STATE_OF[m].top === state.top && STATE_OF[m].sub === state.sub
  );
  return hit ?? null;
}

const isHoliday = (marks: Marks, id: string) => marks[id]?.top === "holiday";

export const markable = (students: readonly StudentRow[], marks: Marks) =>
  students.filter((s) => !isHoliday(marks, s.id));

export function optionsFor(student: StudentRow): SavedMark[] {
  const all: SavedMark[] = ["here", "away", "rain", "coach"];
  if (!student.isMakeup) all.push("free", "paid");
  return student.isTrial ? all.filter((m) => m !== "here") : all;
}

export function tapped(student: StudentRow, current: AttState | undefined, mark: Mark): AttState {
  const next: Mark = mark === "here" && student.isTrial ? "ask" : mark;
  return markOf(current) === next ? { top: "unmarked", sub: null } : STATE_OF[next];
}

export const cameAnyway = (mark: Mark | null) =>
  mark === "here" || mark === "free" || mark === "paid" || mark === "ask";

export function allPresent(
  students: readonly StudentRow[],
  marks: Marks,
  told: Informed
): Marks {
  const next: Marks = { ...marks };
  for (const s of markable(students, marks)) {
    const now = markOf(marks[s.id]);
    if (told.has(s.id) && !cameAnyway(now)) next[s.id] = STATE_OF.away;
    else if (s.isTrial) next[s.id] = now === "free" || now === "paid" ? marks[s.id] : STATE_OF.ask;
    else next[s.id] = STATE_OF.here;
  }
  return next;
}

const bulk = (label: string): BulkState => {
  const o = SET_ALL_OPTIONS.find((x) => x.label === label)!;
  return { top: o.top, sub: o.sub };
};

export function noticeChanges(
  students: readonly StudentRow[],
  saved: Readonly<Record<string, string | null>>,
  before: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>
): { back: StudentRow[]; away: StudentRow[] } {
  const fresh = students.filter((s) => !saved[s.id]);
  return {
    back: fresh.filter((s) => before.has(s.id) && !now.has(s.id)),
    away: fresh.filter((s) => now.has(s.id) && now.get(s.id) !== before.get(s.id)),
  };
}

export function allAbsent(students: readonly StudentRow[], marks: Marks): Marks {
  return applyBulkStatus(markable(students, marks).map((s) => s.id), marks, bulk("Absent"));
}

export function marksReplaced(students: readonly StudentRow[], before: Marks, after: Marks): StudentRow[] {
  return students.filter((s) => {
    const was = markOf(before[s.id]);
    return was !== null && was !== "ask" && was !== markOf(after[s.id]);
  });
}

export function marksFor(mode: Mode, students: readonly StudentRow[], marks: Marks): Marks {
  if (mode === "ran") return marks;
  return applyBulkStatus(
    markable(students, marks).map((s) => s.id),
    marks,
    bulk(mode === "rain" ? "Cancelled — Rain" : "Cancelled — Coach")
  );
}

export function marksUnderneath(
  marks: Marks,
  shown: Marks,
  replaced: ReadonlySet<string>,
  back: readonly StudentRow[],
  away: readonly StudentRow[]
): Marks {
  const next: Marks = { ...marks };
  for (const id of replaced) next[id] = shown[id];
  for (const s of back) if (markOf(next[s.id]) === "away") next[s.id] = { top: "unmarked", sub: null };
  for (const s of away) if (markOf(next[s.id]) === null || cameAnyway(markOf(next[s.id]))) next[s.id] = STATE_OF.away;
  return next;
}

export function modeOf(students: readonly StudentRow[], marks: Marks): Mode {
  const seen = new Set(markable(students, marks).map((s) => markOf(marks[s.id])));
  if (seen.size !== 1) return "ran";
  if (seen.has("rain")) return "rain";
  return seen.has("coach") ? "coach" : "ran";
}

export function tally(marks: readonly (Mark | null)[]): string {
  const known = marks.filter((m): m is SavedMark => m !== null && m !== "ask");
  const kinds = COUNT_ORDER.filter((k) => known.includes(k));
  if (kinds.length === 1 && kinds[0] === "rain") return "Rained out";
  if (kinds.length === 1 && kinds[0] === "coach") return "Cancelled";
  return kinds.map((k) => `${known.filter((m) => m === k).length} ${COUNT_WORD[k]}`).join(", ");
}

export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? "";
export const childCount = (n: number) => `${n} ${n === 1 ? "child" : "children"}`;
export const lessonCount = (n: number) => `${n} ${n === 1 ? "lesson" : "lessons"}`;

export function saveButton(
  students: readonly StudentRow[],
  marks: Marks,
  mode: Mode,
  laterLessons: number
): { ready: boolean; label: string } {
  const kids = markable(students, marks);
  if (mode !== "ran") {
    const what = mode === "rain" ? "rained out" : "cancelled";
    return { ready: true, label: `Save: ${what}${laterLessons > 0 ? `, ${lessonCount(laterLessons + 1)}` : ""}` };
  }
  const left = kids.filter((s) => markOf(marks[s.id]) === null);
  if (left.length === 1) return { ready: false, label: `Mark ${firstName(left[0].full_name)} to save` };
  if (left.length > 1) {
    return {
      ready: false,
      label:
        left.length === kids.length
          ? `Mark all ${kids.length} children to save`
          : `Mark ${left.length} more children to save`,
    };
  }
  const ask = kids.find((s) => markOf(marks[s.id]) === "ask");
  if (ask) return { ready: false, label: `Choose free or paid for ${firstName(ask.full_name)}` };
  const words = tally(kids.map((s) => markOf(marks[s.id])));
  return { ready: true, label: `Save: ${words.charAt(0).toLowerCase()}${words.slice(1)}` };
}
