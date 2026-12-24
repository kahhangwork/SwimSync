import { addDays } from "@/lib/scheduleWeek";
import type { Child, Family, Lesson, School } from "../types";
import { WEEKS_AHEAD } from "../constants";
import { schoolOf } from "./family";
import { lastDay } from "./lessons";

export type HomeView =
  | { kind: "next"; lesson: Lesson }
  | { kind: "none"; why: string }
  | { kind: "waiting"; child: string; school: School }
  | { kind: "noChildren"; joined: boolean };

export const isOn = (l: Lesson) => !l.cancelled && !l.notice;

export function homeView(f: Family): HomeView {
  const active = f.children.filter((c) => c.active);
  const inClass = active.some((c) => c.classes.length > 0);
  const known = inClass ? f.upcoming.filter((l) => l.date <= lastDay(f.today)) : f.upcoming;
  const next = known.find(isOn);
  if (next) return { kind: "next", lesson: next };
  if (f.children.length === 0) return { kind: "noChildren", joined: f.schools.some((s) => s.active) };
  if (!inClass && f.upcoming.length === 0 && active.length > 0 && !f.past.some((p) => active.some((c) => c.id === p.childId))) {
    const school = schoolOf(f, active[0].schoolId);
    if (school) return { kind: "waiting", child: active[0].name, school };
  }
  if (known.length > 0 && known.every((l) => l.notice || l.cancelled)) {
    const all = inClass ? `lesson in the next ${WEEKS_AHEAD} weeks` : "lesson booked so far";
    return {
      kind: "none",
      why: known.some((l) => !l.cancelled)
        ? `The school knows you'll miss every ${all}.`
        : `Every ${all} is cancelled.`,
    };
  }
  return { kind: "none", why: inClass ? `No lessons in the next ${WEEKS_AHEAD} weeks.` : "The school has not picked a class yet." };
}

export function homeNews(f: Family): { cancelled: Lesson[]; away: Lesson[] } {
  const next = f.upcoming.findIndex(isOn);
  const soon = addDays(f.today, 7);
  const near = f.upcoming.filter((l, i) => next === -1 || i < next || l.date <= soon);
  return { cancelled: near.filter((l) => l.cancelled), away: near.filter((l) => !l.cancelled && l.notice) };
}

export const settingUp = (f: Family, v: HomeView): Child | null =>
  v.kind === "waiting" ? (f.children.find((c) => c.active) ?? null) : null;
