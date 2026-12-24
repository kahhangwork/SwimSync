import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import { useAttendanceLoad } from "./useAttendanceLoad";
import { useSaveAttendance } from "./useSaveAttendance";
import { allAbsent, allPresent, firstName, marksFor, marksReplaced, modeOf, noticeChanges, saveButton, STATE_OF, tapped, type Mark, type Mode } from "./marks";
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

  const showToast = useAppStore((s) => s.showToast);
  const [checking, setChecking] = useState(false);
  const pressed = useRef(false);
  const tappedOne = useRef(new Set<string>());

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

  async function noticesUnchanged(): Promise<boolean> {
    if (mode !== "ran") return true;
    const now = await lesson.refreshNotices();
    if (!now) {
      if (lesson.noticesFailed) return true;
      showToast("Not saved yet. Messages from parents could not be checked. Check the marks, then save again.", "error");
      return false;
    }
    const { back, away } = noticeChanges(students, marks, lesson.loadedStatuses.current, told, now);
    if (back.length + away.length === 0) return true;
    const own = (s: StudentRow) => tappedOne.current.has(s.id);
    const filled = away.filter((s) => !own(s));
    const kept = away.filter(own);
    setAttendance((prev) => ({
      ...prev,
      ...Object.fromEntries(back.filter((s) => !own(s)).map((s) => [s.id, UNMARKED])),
      ...Object.fromEntries(filled.map((s) => [s.id, STATE_OF.away])),
    }));
    const names = (rows: StudentRow[]) => rows.map((s) => s.full_name).join(" and ");
    const news = [
      back.length > 0 ? `${names(back)} can come after all.` : "",
      filled.length > 0 ? `The school was just told that ${names(filled)} can't come, so Absent is filled in.` : "",
      kept.length > 0 ? `The school was just told that ${names(kept)} can't come. Your mark is kept.` : "",
    ].filter(Boolean);
    showToast(`Not saved yet. ${news.join(" ")} Check the marks, then save again.`, "error");
    return false;
  }

  async function checkThenSave() {
    if (pressed.current) return;
    pressed.current = true;
    setChecking(true);
    try {
      if (await noticesUnchanged()) await handleSave();
    } finally {
      pressed.current = false;
      setChecking(false);
    }
  }

  function reload() {
    tappedOne.current.clear();
    setChosen(null);
    setTouched(false);
    setLater(false);
    return lesson.load();
  }

  function setMark(student: StudentRow, mark: Mark) {
    setTouched(true);
    setChosen("ran");
    if (tapped(student, marks[student.id], mark).top === "unmarked") tappedOne.current.delete(student.id);
    else tappedOne.current.add(student.id);
    setAttendance((prev) => ({ ...prev, [student.id]: tapped(student, prev[student.id], mark) }));
  }

  function setMode(next: Mode) {
    if (next === mode) return;
    setTouched(true);
    tappedOne.current.clear();
    if (next === "ran" && modeOf(students, attendance) !== "ran") {
      setAttendance((prev) =>
        Object.fromEntries(Object.entries(prev).map(([id, s]) => [id, s.top === "holiday" ? s : UNMARKED]))
      );
    }
    setChosen(next);
  }

  function setAll(what: "present" | "absent") {
    const next = what === "present" ? allPresent(students, attendance, told) : allAbsent(students, attendance);
    const replaced = marksReplaced(students, attendance, next);
    const apply = () => {
      setTouched(true);
      setChosen("ran");
      replaced.forEach((s) => tappedOne.current.delete(s.id));
      if (what === "absent") students.forEach((s) => tappedOne.current.add(s.id));
      setAttendance(next);
    };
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
    saving: saving || checking,
    handleSave: checkThenSave,
    button: saveButton(students, marks, mode, alsoLater ? laterLessons : 0),
  };
}

export type LessonMarking = ReturnType<typeof useLessonMarking>;
