import { useEffect, useRef } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { canMark } from "@/lib/coachRoster";
import { useAttendanceLoad } from "./useAttendanceLoad";
import { useSaveAttendance } from "./useSaveAttendance";
import { markable, marksFor, type Mode } from "./marks";

export type LaterOutcome = { saved: true } | { saved: false; why: string };

export type LoadedLesson = ReturnType<typeof useAttendanceLoad>;

export function useLaterLoad(classId: string, date: string): LoadedLesson {
  const lesson = useAttendanceLoad(classId, date);
  useEffect(() => {
    void lesson.load();
  }, [classId, date]);
  return lesson;
}

export function useSaveLater({
  lesson,
  classId,
  date,
  mode,
  isStarted,
  onDone,
}: {
  lesson: LoadedLesson;
  classId: string;
  date: string;
  mode: Mode;
  isStarted: () => boolean;
  onDone: (outcome: LaterOutcome) => void;
}) {
  const { students, attendance, blocked, role, loadedStatuses } = lesson;
  const saved = useRef(false);
  const why = useRef("it could not be saved");

  const { handleSave } = useSaveAttendance({
    id: classId,
    date,
    students,
    attendance: marksFor(mode, students, attendance),
    resolved: lesson.resolved,
    setResolved: lesson.setResolved,
    shadowsHere: lesson.shadowsHere,
    loadedStatuses,
    saw: (studentId) => ({ status: loadedStatuses.current[studentId] ?? null }),
    onChanged: (_sessionId, _message, code) => {
      why.current = code === "TR003" ? "a booking in it was just cancelled. Open it, then save it" : "it was already marked";
    },
    leaveScreen: () => {
      saved.current = true;
    },
  });

  function reasonToSkip(): string | null {
    if (mode === "ran") return "nothing was chosen for it";
    if (date !== todayInSg()) return "it isn't today";
    if (isStarted()) return "you have started marking it";
    if (blocked && !blocked.ok) return blocked.title.charAt(0).toLowerCase() + blocked.title.slice(1);
    if (!canMark(role)) return "another coach marks it";
    const someoneMarked = Object.values(loadedStatuses.current).some((s) => s !== null);
    if (someoneMarked || markable(students, attendance).length < students.length) return "it was already marked";
    if (students.length === 0) return "it has no children";
    if (mode === "rain" && lesson.shadowsFailed) return "its shadowing coaches could not be checked";
    if (mode === "rain" && lesson.shadowsHere.length > 0) return "another coach was due to shadow it. Check if they came, then save it";
    return null;
  }

  useEffect(() => {
    const skip = reasonToSkip();
    if (skip) {
      onDone({ saved: false, why: skip });
      return;
    }
    const finish = () =>
      onDone(saved.current ? { saved: true } : { saved: false, why: why.current });
    handleSave().then(finish, finish);
  }, []);
}
