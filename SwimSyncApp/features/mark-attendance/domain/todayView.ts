import { addDays } from "@/lib/scheduleWeek";
import { formatSgStamp } from "@/lib/lessonDates";
import { hasLessonEnded, isNowInRange } from "@/lib/timeOfDay";
import { canMark, roleBadge } from "@/lib/coachRoster";
import { isFinished } from "@/lib/attendanceSummary";
import type { BacklogItem, LessonChild, WeekLesson } from "../types";
import { coachTitle, formatTime } from "./scheduleFormat";
import { fromDBStatus } from "./attendanceStatus";
import { childCount, firstName, lessonCount, markOf, tally } from "./marks";

export type LessonState = "now" | "late" | "later";

export const keyOf = (l: { classId: string; date: string }) => `${l.classId}:${l.date}`;

const byTime = (a: WeekLesson, b: WeekLesson) =>
  a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title);

export function stateOf(l: WeekLesson, today: string, nowMins: number): LessonState {
  if (l.date === today && isNowInRange(l.startTime, l.endTime, nowMins)) return "now";
  return hasLessonEnded(l.date, today, l.endTime, nowMins) ? "late" : "later";
}

export const needsMarks = (l: WeekLesson) => canMark(l.role) && !l.cancelled && l.children.length > 0;

export function todayView({
  lessons,
  backlog,
  today,
  nowMins,
}: {
  lessons: WeekLesson[];
  backlog: BacklogItem[];
  today: string;
  nowMins: number;
}) {
  const all = lessons.filter((l) => l.date === today).sort(byTime);
  const running = all.filter((l) => !l.cancelled);
  const mine = running.filter(needsMarks);
  const toMark = mine.filter((l) => !isFinished(l.progress));
  const done = mine.filter((l) => !toMark.includes(l));
  const past = backlog.map((b) => b.lesson).filter((l) => l.date < today).sort(byTime);
  const now = toMark.filter((l) => stateOf(l, today, nowMins) === "now");
  const next = lessons.filter((l) => l.date > today && !l.cancelled && l.role !== "covered").sort(byTime)[0] ?? null;
  return {
    past,
    now,
    rest: past.length > 0 ? toMark.filter((l) => !now.includes(l)) : toMark,
    done,
    others: all.filter((l) => !mine.includes(l)),
    toMark,
    next,
    lessonCount: running.length,
    childCount: running.reduce((n, l) => n + l.children.length, 0),
  };
}

export type TodayView = ReturnType<typeof todayView>;

export function todayLine(v: TodayView): string {
  if (v.lessonCount === 0) return "No lessons today";
  if (v.toMark.length === 0) {
    const all = v.done.length === 1 ? "Your lesson is marked" : `All ${lessonCount(v.done.length)} are marked`;
    return v.done.length > 0 ? all : lessonCount(v.lessonCount);
  }
  return `${lessonCount(v.lessonCount)}, ${childCount(v.childCount)}. ${v.toMark.length} left to mark`;
}

export function pastNotice(past: WeekLesson[]): { title: string; detail: string } | null {
  if (past.length === 0) return null;
  const dates = [...new Set(past.map((l) => l.date))];
  const from = dates.length === 1 ? ` from ${formatSgStamp(dates[0], { weekday: "long" })}` : "";
  const names = [...new Set(dates.map((d) => formatSgStamp(d, { month: "long" })))];
  const months = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return {
    title: `${lessonCount(past.length)}${from} not marked`,
    detail: `${months} can't be billed until ${past.length === 1 ? "it is" : "they are"} marked.`,
  };
}

export function laterThan(
  lesson: WeekLesson,
  toMark: WeekLesson[],
  today: string,
  started: ReadonlySet<string>
): WeekLesson[] {
  if (lesson.date !== today || isFinished(lesson.progress)) return [];
  return toMark.filter(
    (l) =>
      l.date === today &&
      l.startTime > lesson.startTime &&
      l.progress.kind !== "partial" &&
      !isFinished(l.progress) &&
      !started.has(keyOf(l))
  );
}

export const shortDay = (date: string) =>
  formatSgStamp(date, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
export const longDay = (date: string) =>
  formatSgStamp(date, { weekday: "long", day: "numeric", month: "short" }).replace(",", "");

export const whenOf = (l: WeekLesson, today: string) =>
  `${l.date === today ? "" : `${shortDay(l.date)}, `}${formatTime(l.startTime)}`;

export function nextDayWord(date: string, today: string): string {
  return date === addDays(today, 1) ? "tomorrow" : shortDay(date);
}

export function namesOf(children: readonly LessonChild[]): string {
  const names = children.map((c) => firstName(c.name));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

export const savedTally = (l: WeekLesson) =>
  tally(l.children.map((c) => (c.status ? markOf(fromDBStatus(c.status)) : null))) || "Public holiday, no charge";

const ROLE_LINE = { cover: "Covering this lesson", shadow: "Shadowing this lesson", covered: "Another coach takes this one" };
export function roleLine(l: WeekLesson): string | null {
  if (!roleBadge(l.role)) return null;
  if (l.role === "cover" && l.classCoach) return `Covering for ${coachTitle(l.classCoach)}`;
  return ROLE_LINE[l.role as keyof typeof ROLE_LINE];
}

export type LessonTag = { label: string; tone: "neutral" | "info" | "warning" | "danger" | "success" };

export function tagOf(l: WeekLesson, today: string, nowMins: number): LessonTag | null {
  if (l.cancelled) return { label: "Cancelled", tone: "warning" };
  const badge = roleBadge(l.role);
  if (badge && !canMark(l.role)) return { label: badge, tone: "neutral" };
  if (l.children.length === 0) return { label: "No children", tone: "neutral" };
  if (isFinished(l.progress)) return { label: "Marked", tone: "success" };
  const state = stateOf(l, today, nowMins);
  if (state === "now") return { label: "Now", tone: "info" };
  if (state === "late") {
    if (l.progress.kind === "partial") {
      return { label: `${l.progress.marked} of ${l.progress.total} marked`, tone: l.date < today ? "danger" : "warning" };
    }
    return { label: "Not marked", tone: l.date < today ? "danger" : "warning" };
  }
  return l.date === today ? { label: "Later", tone: "neutral" } : null;
}
