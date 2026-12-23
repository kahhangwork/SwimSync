import { layoutLanes, type CalendarLesson } from "@/lib/calendarLessons";
import { lessonHref } from "@/components/calendar/LessonTooltip";
import { formatTime } from "@/lib/utils";
import type { Tone } from "@/components/ui/Tag";
import type { CoachLane, NextLessons, TodayBoard } from "../types";

const NARROWEST_BLOCK_PX = 120;
const SHORTEST_LESSON = 30;

const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour % 24 >= 12 ? "PM" : "AM"}`;

const runs = (l: CalendarLesson) => l.progress !== "cancelled" && l.progress !== "holiday";

export function dayCount(lessons: readonly CalendarLesson[], date: string): NextLessons {
  const on = lessons.filter((l) => l.date === date && runs(l));
  return { date, lessons: on.length, swimmers: new Set(on.flatMap((l) => l.students.map((s) => s.id))).size };
}

export function nextLessons(lessons: readonly CalendarLesson[], today: string): NextLessons | null {
  const first = lessons.find((l) => l.date > today && runs(l));
  return first ? dayCount(lessons, first.date) : null;
}

export function countText({ lessons, swimmers }: NextLessons): string {
  return `${lessons} ${lessons === 1 ? "lesson" : "lessons"}, ${swimmers} ${swimmers === 1 ? "swimmer" : "swimmers"}`;
}

export function todayBoard(lessons: readonly CalendarLesson[], today: string, nowMinutes: number): TodayBoard {
  const all = lessons.filter((l) => l.date === today);
  if (all.length === 0) return { lanes: [], hours: [], minWidth: 0 };
  const nextStart = Math.min(...all.filter((l) => l.progress === "upcoming" && l.startMin > nowMinutes).map((l) => l.startMin));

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
        return l.startMin === nextStart ? ["Next", "info"] : ["Later", "neutral"];
    }
  };

  const from = Math.floor(Math.min(...all.map((l) => l.startMin)) / 60);
  const to = Math.ceil(Math.max(...all.map((l) => l.endMin)) / 60);
  const span = (to - from) * 60;
  const percent = (minutes: number) => (minutes / span) * 100;
  const shortest = Math.max(SHORTEST_LESSON, Math.min(...all.map((l) => l.endMin - l.startMin)));

  const byCoach = new Map<string, CalendarLesson[]>();
  for (const l of all) {
    const coach = l.mainCoach.id ?? "";
    byCoach.set(coach, [...(byCoach.get(coach) ?? []), l]);
  }

  const lanes: CoachLane[] = [...byCoach].map(([id, own]) => {
    const placed = layoutLanes(own);
    return {
      key: id || "none",
      coach: id ? own[0].mainCoach.name : "No coach",
      rows: Math.max(...own.map((l) => placed.get(l.key)!.lanes)),
      lessons: own.map((l) => {
        const [status, tone] = tag(l);
        const total = l.enrolled + l.guests;
        return {
          key: l.key,
          href: lessonHref(l),
          title: l.title,
          colour: l.colourKey,
          time: formatTime(l.start),
          children: l.capacity ? `${total} of ${l.capacity} places` : `${total} ${total === 1 ? "child" : "children"}`,
          status,
          tone,
          left: percent(l.startMin - from * 60),
          width: percent(l.endMin - l.startMin),
          row: placed.get(l.key)!.lane,
        };
      }),
    };
  });

  return {
    lanes: lanes.sort((a, b) => a.coach.localeCompare(b.coach)),
    hours: Array.from({ length: to - from }, (_, i) => ({ label: hourLabel(from + i), left: percent(i * 60) })),
    minWidth: Math.round((span * NARROWEST_BLOCK_PX) / shortest),
  };
}
