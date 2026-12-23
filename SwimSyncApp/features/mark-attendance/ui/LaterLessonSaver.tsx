import React from "react";
import { useLaterLoad, useSaveLater, type LaterOutcome, type LoadedLesson } from "../domain/useLaterLesson";
import type { Mode } from "../domain/marks";
import type { WeekLesson } from "../types";

type Props = {
  lesson: WeekLesson;
  mode: Mode;
  isStarted: (lesson: WeekLesson) => boolean;
  onDone: (outcome: LaterOutcome) => void;
};

function SaveOnce({ loaded, lesson, mode, isStarted, onDone }: Props & { loaded: LoadedLesson }) {
  useSaveLater({
    lesson: loaded,
    classId: lesson.classId,
    date: lesson.date,
    mode,
    isStarted: () => isStarted(lesson),
    onDone,
  });
  return null;
}

export function LaterLessonSaver(p: Props) {
  const loaded = useLaterLoad(p.lesson.classId, p.lesson.date);
  return loaded.loading ? null : <SaveOnce {...p} loaded={loaded} />;
}
