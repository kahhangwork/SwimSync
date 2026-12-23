import { useState } from "react";
import { confirmAction } from "@/lib/confirm";
import { useAttendanceLoad } from "./useAttendanceLoad";
import { useSaveAttendance } from "./useSaveAttendance";
import { allAbsent, allPresent, firstName, marksFor, marksReplaced, modeOf, saveButton, tapped, type Mark, type Mode } from "./marks";
import type { AttState, StudentRow } from "../types";

export type SavedLesson = { mode: Mode; later: boolean };

const UNMARKED: AttState = { top: "unmarked", sub: null };

export function useLessonMarking({
  classId,
  date,
  laterLessons,
  onSaved,
}: {
  classId: string;
  date: string;
  laterLessons: number;
  onSaved: (saved: SavedLesson) => void;
}) {
  const lesson = useAttendanceLoad(classId, date);
  const { students, attendance, setAttendance, setShadowsHere, told } = lesson;
  const [chosen, setChosen] = useState<Mode | null>(null);
  const [touched, setTouched] = useState(false);
  const [later, setLater] = useState(false);

  const mode = chosen ?? modeOf(students, attendance);
  const marks = marksFor(mode, students, attendance);
  const alsoLater = later && mode !== "ran" && laterLessons > 0;

  const { saving, handleSave } = useSaveAttendance({
    id: classId,
    date,
    students,
    attendance: marks,
    resolved: lesson.resolved,
    setResolved: lesson.setResolved,
    shadowsHere: lesson.shadowsHere,
    loadedStatuses: lesson.loadedStatuses,
    leaveScreen: () => {
      setTouched(false);
      onSaved({ mode, later: alsoLater });
    },
  });

  function reload() {
    setChosen(null);
    setTouched(false);
    setLater(false);
    return lesson.load();
  }

  function setMark(student: StudentRow, mark: Mark) {
    setTouched(true);
    setChosen("ran");
    setAttendance((prev) => ({ ...prev, [student.id]: tapped(student, prev[student.id], mark) }));
  }

  function setMode(next: Mode) {
    if (next === mode) return;
    setTouched(true);
    if (next === "ran" && modeOf(students, attendance) !== "ran") {
      setAttendance((prev) =>
        Object.fromEntries(Object.entries(prev).map(([id, s]) => [id, s.top === "holiday" ? s : UNMARKED]))
      );
    }
    setChosen(next);
  }

  function setAll(what: "present" | "absent") {
    const next = what === "present" ? allPresent(students, attendance, told) : allAbsent(students, attendance);
    const apply = () => {
      setTouched(true);
      setChosen("ran");
      setAttendance(next);
    };
    const replaced = marksReplaced(students, attendance, next);
    if (replaced.length === 0) return apply();
    const who = replaced.map((s) => firstName(s.full_name)).join(", ");
    confirmAction("Change marks already made?", `This also changes the mark you made for ${who}.`, apply, `All ${what}`);
  }

  function toggleCoach(coachId: string) {
    setTouched(true);
    setShadowsHere((prev) => prev.map((c) => (c.coach_id === coachId ? { ...c, present: !c.present } : c)));
  }

  return {
    ...lesson,
    reload,
    mode,
    marks,
    touched,
    later,
    toggleLater: () => setLater((v) => !v),
    setMark,
    setMode,
    setAll,
    toggleCoach,
    saving,
    handleSave,
    button: saveButton(students, marks, mode, alsoLater ? laterLessons : 0),
  };
}

export type LessonMarking = ReturnType<typeof useLessonMarking>;
