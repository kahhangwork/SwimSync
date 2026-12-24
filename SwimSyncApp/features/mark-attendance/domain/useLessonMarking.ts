import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import type { ScreenSaw } from "@/lib/attendancePayload";
import { fromDBStatus } from "./attendanceStatus";
import { useAttendanceLoad } from "./useAttendanceLoad";
import { useSaveAttendance, type Refusal } from "./useSaveAttendance";
import { allAbsent, allPresent, cameAnyway, firstName, markOf, marksFor, marksUnderneath, marksReplaced, modeOf, noticeChanges, saveButton, STATE_OF, tapped, type Mark, type Mode } from "./marks";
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
  const me = useAppStore((s) => s.session?.id);
  const pressed = useRef(false);
  const warned = useRef(new Set<string>());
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
    saw,
    onChanged: showWhatChanged,
    leaveScreen: () => {
      setTouched(false);
      onSaved({ mode, later: alsoLater });
    },
  });

  function saw(studentId: string): ScreenSaw {
    const status = lesson.loadedStatuses.current[studentId] ?? null;
    if (mode !== "ran" || status !== null || warned.current.has(studentId)) return { status };
    return { status, notice: told.get(studentId) ?? null };
  }

  async function showWhatChanged(sessionId: string, refusal: Refusal) {
    const now = await lesson.refresh(sessionId);
    if (now === "superseded" || now === "unreadable") {
      if (now === "unreadable" && refusal.code === "AN001" && refusal.studentId) warned.current.add(refusal.studentId);
      showToast(refusal.text, "error");
      return;
    }
    warned.current.clear();
    const { changed } = now;
    const replaced = new Set(changed.map((c) => c.student.id));
    const { back, away } = noticeChanges(now.students, lesson.loadedStatuses.current, told, now.told);
    const gone = students.filter((s) => !now.students.includes(s));
    const own = (s: StudentRow) => tappedOne.current.has(s.id) && !replaced.has(s.id);
    const came = away.filter((s) => replaced.has(s.id) || cameAnyway(markOf(marks[s.id])));
    const filled = came.filter((s) => !own(s));
    const kept = came.filter(own);
    const rest = away.filter((s) => !came.includes(s));
    const next = {
      ...marks,
      ...Object.fromEntries(changed.map((c) => [c.student.id, c.status ? fromDBStatus(c.status) : UNMARKED])),
      ...Object.fromEntries(back.filter((s) => !own(s) && markOf(marks[s.id]) === "away").map((s) => [s.id, UNMARKED])),
      ...Object.fromEntries(filled.map((s) => [s.id, STATE_OF.away])),
    };
    const wholeLesson = mode !== "ran" && modeOf(now.students, next) === mode;
    replaced.forEach((id) => tappedOne.current.delete(id));
    setAttendance(wholeLesson ? marksUnderneath(attendance, next, replaced, back, away) : next);
    setChosen(now.students.length === 0 ? null : wholeLesson ? mode : "ran");
    if (!wholeLesson) setLater(false);
    if (now.students.length === 0) setTouched(false);
    const names = (rows: StudentRow[]) => rows.map((s) => s.full_name).join(" and ");
    const makers = [...new Map(changed.map((c) => [c.by?.id, c.by])).values()];
    const news = [
      ...makers.map((by) => {
        const theirs = names(changed.filter((c) => c.by?.id === by?.id).map((c) => c.student));
        if (!by) return `The saved mark for ${theirs} was removed.`;
        return `${by.id === me ? "You" : by.name} marked ${theirs} while this was open. The new marks are shown.`;
      }),
      gone.length > 0 ? `${names(gone)} is off the list, because the booking was cancelled.` : "",
      back.length > 0 ? `${names(back)} can come after all.` : "",
      filled.length > 0 ? `The school was just told that ${names(filled)} can't come, so Absent is filled in.` : "",
      kept.length > 0 ? `The school was just told that ${names(kept)} can't come. Your mark is kept.` : "",
      rest.length > 0 ? `The school was just told that ${names(rest)} can't come.` : "",
      alsoLater && !wholeLesson ? "Your later lessons are not included now." : "",
    ].filter(Boolean);
    const then = now.students.length > 0 ? " Check the marks, then save again." : "";
    showToast(news.length > 0 ? `Not saved yet. ${news.join(" ")}${then}` : refusal.text, "error");
  }

  async function saveOnce() {
    if (pressed.current) return;
    pressed.current = true;
    try {
      await handleSave();
    } finally {
      pressed.current = false;
    }
  }

  function reload() {
    tappedOne.current.clear();
    warned.current.clear();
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
    saving,
    handleSave: saveOnce,
    button: saveButton(students, marks, mode, alsoLater ? laterLessons : 0),
  };
}

export type LessonMarking = ReturnType<typeof useLessonMarking>;
