import type { CalendarLesson } from "@/lib/calendarLessons";
import { lessonHref } from "@/components/calendar/LessonTooltip";
import { formatTime } from "@/lib/utils";
import type { Tone } from "@/components/ui/Tag";
import type { TodayLesson } from "../types";

export const TODAY_SHOWN = 5;

export function todayLessons(
  lessons: readonly CalendarLesson[],
  today: string,
  nowMinutes: number
): { shown: TodayLesson[]; more: number } {
  const all = lessons.filter((l) => l.date === today);
  const nextKey = all.find((l) => l.progress === "upcoming" && l.startMin > nowMinutes)?.key;

  const tag = (l: CalendarLesson): [string, Tone] => {
    const ended = l.endMin <= nowMinutes;
    const total = l.enrolled + l.guests;
    switch (l.progress) {
      case "complete":
        return ["Marked", "success"];
      case "unmarked":
        return ["Needs marking", "danger"];
      case "partial":
        return [`${l.marked} of ${total} marked`, ended ? "danger" : "info"];
      case "holiday":
        return ["Holiday", "neutral"];
      case "cancelled":
        return ["Cancelled", "neutral"];
      case "no-students":
        return ["No children", "neutral"];
      case "upcoming":
        if (l.startMin <= nowMinutes) return ["Now", "info"];
        return l.key === nextKey ? ["Next", "info"] : ["Later", "neutral"];
    }
  };

  const rows = all.map((l) => {
    const [status, tone] = tag(l);
    const total = l.enrolled + l.guests;
    return {
      settled: tone === "success" || status === "Holiday" || status === "Cancelled",
      key: l.key,
      href: lessonHref(l),
      title: l.title,
      detail: `${formatTime(l.start)} · ${l.mainCoach.name} · ${total} ${total === 1 ? "child" : "children"}`,
      status,
      tone,
    };
  });
  let drop = Math.max(0, rows.length - TODAY_SHOWN);
  const more = drop;
  const open = rows.filter((r) => !(r.settled && drop > 0 && drop--));
  return { shown: open.slice(0, TODAY_SHOWN).map(({ settled: _settled, ...r }) => r), more };
}

export function lessonsRunning(lessons: readonly CalendarLesson[]): number {
  return lessons.filter((l) => l.progress !== "cancelled" && l.progress !== "holiday").length;
}
