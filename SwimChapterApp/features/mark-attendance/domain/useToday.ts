import { useCallback, useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { todayInSg } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { addDays } from "@/lib/scheduleWeek";
import type { WeekLesson } from "../types";
import { lessonCount, type Mode } from "./marks";
import { keyOf, laterThan, stateOf, todayView, whenOf } from "./todayView";
import type { LaterOutcome } from "./useLaterLesson";
import { useScheduleLoad } from "./useScheduleLoad";
import type { SavedLesson } from "./useLessonMarking";

export const OPEN_PAST = 3;

type Step = { lesson: WeekLesson; mode: Mode };
type Queue = { steps: Step[]; taken: string[]; modes: Mode[]; skipped: string[]; saved: number };

const NO_QUEUE: Queue = { steps: [], taken: [], modes: [], skipped: [], saved: 0 };

export function useToday() {
  const showToast = useAppStore((s) => s.showToast);
  const today = todayInSg();
  const nowMins = nowMinutesInSg();
  const load = useScheduleLoad({
    weekOffset: 0,
    todayDate: today,
    nowMins,
    weekStart: today,
    weekEnd: addDays(today, 13),
  });
  const { loadData, session } = load;

  const [ready, setReady] = useState(false);
  const turn = useRef(0);
  const [refresh, setRefresh] = useState(0);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [started, setStarted] = useState<Set<string>>(new Set());
  const startedNow = useRef(started);
  startedNow.current = started;
  const [queue, setQueueState] = useState<Queue | null>(null);
  const queueNow = useRef<Queue | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [settling, setSettling] = useState<string[]>([]);

  const view = todayView({ lessons: load.weekLessons, backlog: load.needsMarking, today, nowMins });

  const onFocus = useCallback(async () => {
    const mine = ++turn.current;
    await loadData();
    if (mine !== turn.current || !session) return;
    setReady(true);
    setRefresh((n) => n + 1);
  }, [loadData, session]);

  const setTouched = useCallback((key: string, touched: boolean) => {
    setStarted((prev) => {
      if (prev.has(key) === touched) return prev;
      const next = new Set(prev);
      if (touched) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  function setQueue(next: Queue | null) {
    queueNow.current = next;
    setQueueState(next);
  }

  const laterFor = (lesson: WeekLesson) =>
    laterThan(lesson, view.toMark, today, started).filter((l) => !queueNow.current?.taken.includes(keyOf(l)));

  async function onSaved(lesson: WeekLesson, saved: SavedLesson) {
    const running = queueNow.current;
    if (!running) setProblems([]);
    const later = saved.later ? laterFor(lesson) : [];
    if (later.length === 0) {
      await loadData();
      setRefresh((n) => n + 1);
      return;
    }
    const q = running ?? NO_QUEUE;
    setQueue({
      ...q,
      steps: [...q.steps, ...later.map((l) => ({ lesson: l, mode: saved.mode }))],
      taken: [...q.taken, keyOf(lesson), ...later.map(keyOf)],
      modes: [...q.modes, saved.mode],
      saved: q.saved + 1,
    });
  }

  async function onLaterDone(outcome: LaterOutcome) {
    const q = queueNow.current;
    if (!q) return;
    const [{ lesson }, ...rest] = q.steps;
    const next: Queue = {
      ...q,
      steps: rest,
      saved: q.saved + (outcome.saved ? 1 : 0),
      skipped: outcome.saved ? q.skipped : [...q.skipped, `${whenOf(lesson, today)}, ${lesson.title}: ${outcome.why}.`],
    };
    if (rest.length > 0) {
      setQueue(next);
      return;
    }
    setSettling(next.taken);
    setQueue(null);
    setProblems(next.skipped);
    const what = new Set(next.modes).size > 1 ? "" : next.modes[0] === "rain" ? ": rained out" : ": cancelled";
    showToast(
      `Saved. ${lessonCount(next.saved)}${what}.`,
      next.skipped.length > 0 ? "info" : "success"
    );
    await loadData();
    setRefresh((n) => n + 1);
    setSettling([]);
  }

  function isSaving(lesson: WeekLesson) {
    const key = keyOf(lesson);
    if (!queue) return settling.includes(key);
    return queue.taken.includes(key) && !queue.steps.slice(1).some((s) => keyOf(s.lesson) === key);
  }

  const isOpen = (lesson: WeekLesson) =>
    opened.has(keyOf(lesson)) || started.has(keyOf(lesson)) || (lesson.date === today && stateOf(lesson, today, nowMins) !== "later");

  return {
    today,
    nowMins,
    view,
    ready,
    failed: load.failed,
    truncated: load.truncated,
    refresh,
    onFocus,
    onSaved,
    laterFor,
    setTouched,
    isStarted: (lesson: WeekLesson) => startedNow.current.has(keyOf(lesson)),
    isSaving,
    isOpen,
    open: (lesson: WeekLesson) => setOpened((prev) => new Set(prev).add(keyOf(lesson))),
    queue,
    onLaterDone,
    problems,
    clearProblems: () => setProblems([]),
  };
}
