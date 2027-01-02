import React, { useEffect } from "react";
import { View } from "react-native";
import { Sheet } from "@/components/ui/Sheet";
import { confirmAction } from "@/lib/confirm";
import type { WeekLesson } from "../types";
import { useLessonMarking } from "../domain/useLessonMarking";
import { shortDay } from "../domain/todayView";
import { formatTime } from "../domain/scheduleFormat";
import { MarkingBody } from "./MarkingBody";

export function MarkSheet(p: {
  lesson: WeekLesson;
  onSaved: () => void;
  onChild: (id: string) => void;
  onClose: () => void;
}) {
  const { lesson, onSaved, onChild, onClose } = p;
  const marking = useLessonMarking({ classId: lesson.classId, date: lesson.date, laterLessons: 0, onSaved });
  const { reload, touched, saving } = marking;

  useEffect(() => {
    void reload();
  }, [lesson.classId, lesson.date]);

  function close() {
    if (saving) return;
    if (!touched) return onClose();
    confirmAction("Leave without saving?", "Your changes to this lesson are not saved. Leave without saving?", onClose, "Leave");
  }

  return (
    <Sheet title={lesson.title} sub={`${shortDay(lesson.date)}, ${formatTime(lesson.startTime)}`} onClose={close}>
      <View className="-mt-3">
        <MarkingBody
        marking={marking}
        lessonName={`${lesson.title}, ${formatTime(lesson.startTime)}`}
        laterLessons={0}
        onChild={onChild}
        />
      </View>
    </Sheet>
  );
}
