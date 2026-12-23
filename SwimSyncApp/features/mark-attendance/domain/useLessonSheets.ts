import { useState } from "react";
import type { WeekLesson } from "../types";

export function useLessonSheets() {
  const [lesson, setLesson] = useState<WeekLesson | null>(null);
  const [marking, setMarking] = useState<WeekLesson | null>(null);
  const [child, setChild] = useState<{ id: string; lesson: WeekLesson | null } | null>(null);
  return {
    lesson,
    marking,
    child,
    openLesson: setLesson,
    openMarking: (l: WeekLesson) => {
      setLesson(null);
      setMarking(l);
    },
    openChild: (id: string, from: WeekLesson | null = null) => setChild({ id, lesson: from }),
    closeLesson: () => setLesson(null),
    closeMarking: () => setMarking(null),
    closeChild: () => setChild(null),
  };
}

export type LessonSheets = ReturnType<typeof useLessonSheets>;
