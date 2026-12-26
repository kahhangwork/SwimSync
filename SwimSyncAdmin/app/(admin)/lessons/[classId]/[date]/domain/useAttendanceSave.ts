"use client";


import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useLessonReview } from "@/components/LessonReview";
import type { MarkNowRow } from "../dao/lessonDetail.repo";
import type { LessonNow } from "./useLessonDetail";
import { supabaseSaveDeps } from "../dao/lessonDetail.save";
import { saveAdminAttendance, type SaveEntry } from "./adminAttendanceSave";
import { holidayTransitions, optionsForKind, rowEditable, type DbStatus } from "./lessonMarking";
import { newlyTold } from "./lessonDetailRows";
import type { ClassInfo, Marks, Notices, RosterRow, SaveMsg } from "../types";

function lastChangedBy(mark: MarkNowRow | undefined): { id: string; name: string } | null {
  if (!mark) return null;
  const edited = mark.status !== "holiday" && mark.last_edited_by;
  return edited
    ? { id: edited, name: mark.editor?.full_name ?? "Someone" }
    : { id: mark.marked_by, name: mark.marker?.full_name ?? "Someone" };
}

export function useAttendanceSave(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  actorId: string | null;
  sessionId: string | null;
  roster: RosterRow[];
  labels: Map<string, string>;
  notices: Notices;
  refreshLesson: (sessionId: string) => Promise<LessonNow | null>;
  fillsAbsent: boolean;
  draft: Marks;
  setDraft: Dispatch<SetStateAction<Marks>>;
  newRowsAllowed: boolean;
  reload: () => void;
}) {
  const { classId, date, cls, actorId, sessionId, roster, labels, notices, refreshLesson, fillsAbsent, draft, setDraft, newRowsAllowed, reload } = input;
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const { enabled } = useLessonReview();
  const [saveMsg, setSaveMsg] = useState<SaveMsg>(null);
  const [confirmHoliday, setConfirmHoliday] = useState<number | null>(null);

  async function whatChanged(sid: string, refusal: string): Promise<string> {
    const now = await refreshLesson(sid);
    if (!now) return `${refusal} This page could not update, so reload it first.`;
    const { marks, gone, notices: current } = now;
    const names = (rows: RosterRow[]) => rows.map((r) => labels.get(r.studentId) ?? r.name).join(", ");
    const changed = roster.filter((r) => !gone.includes(r) && (marks.get(r.studentId)?.status ?? null) !== r.prev);
    const maker = (r: RosterRow) => lastChangedBy(marks.get(r.studentId));
    const makers = [...new Map(changed.map((r) => [maker(r)?.id, maker(r)])).values()];
    const fresh = roster.filter((r) => r.prev === null && !marks.has(r.studentId) && !gone.includes(r));
    const takenBack = fresh.filter((r) => notices.has(r.studentId) && !current.has(r.studentId));
    const told = newlyTold(notices, current);
    const news = fresh.filter((r) => told.has(r.studentId));
    const removed = changed.filter((r) => fillsAbsent && !marks.has(r.studentId) && current.has(r.studentId));
    const filled = news.filter((r) => fillsAbsent && draft[r.studentId] !== "absent");
    const away = news.filter((r) => !filled.includes(r));
    const changes = [
      ...makers.map((by) => {
        const theirs = changed.filter((r) => maker(r)?.id === by?.id);
        if (!by) return `The saved mark for ${names(theirs)} was removed.`;
        return `${by.id === actorId ? "You" : by.name} marked ${names(theirs)} while this page was open. The new marks are shown.`;
      }),
      gone.length > 0 && `${names(gone)} is off the list, because the booking was cancelled.`,
      takenBack.length > 0 && `The message about ${names(takenBack)} was taken back.`,
      filled.length > 0 && `The school has just been told that ${names(filled)} can’t come, so Absent is filled in.`,
      removed.length > 0 && `The school was told that ${names(removed)} can’t come, so Absent is filled in.`,
      away.length > 0 && `The school has just been told that ${names(away)} can’t come.`,
    ].filter(Boolean);
    return changes.length > 0 ? `Nothing was saved. ${changes.join(" ")} Check the marks, then save again.` : refusal;
  }

  async function doSave() {
    if (!cls || !actorId || writing.current) return;
    if (enabled && roster.some((r) => (r.prev === "holiday") !== (draft[r.studentId] === "holiday"))) {
      setSaveMsg({ kind: "error", text: "Undo the holiday edit and save your other marks. Review each holiday correction separately." });
      return;
    }
    writing.current = true;
    setSaving(true);
    setSaveMsg(null);
    try {
      await saveMarks(actorId);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  async function saveMarks(actorId: string) {
    const entries: SaveEntry[] = roster
      .filter((r) => !enabled || r.prev !== "holiday")
      .filter((r) => draft[r.studentId] !== null && draft[r.studentId] !== undefined)
      .map((r) => ({ studentId: r.studentId, status: draft[r.studentId] as DbStatus, prevStatus: r.prev, notice: notices.get(r.studentId)?.id ?? null }));
    const res = await saveAdminAttendance({ deps: supabaseSaveDeps(), classId, date, actorProfileId: actorId, knownSessionId: sessionId, entries });
    if (!res.ok && res.step === "changed") {
      setSaveMsg({ kind: "error", text: await whatChanged(res.sessionId, res.message) });
      return;
    }
    if (res.ok) {
      setSaveMsg({ kind: "ok", text: res.sent === 0 ? "Nothing to save." : `Saved ${res.sent} mark${res.sent === 1 ? "" : "s"}.${res.emailed ? " A credit-note email was requested." : ""}` });
      reload();
    } else {
      setSaveMsg({ kind: "error", text: res.message });
      if (res.step === "audit") reload();
    }
  }

  function requestSave() {
    const n = holidayTransitions(roster.map((r) => ({ studentId: r.studentId, kind: r.kind, prev: r.prev, next: draft[r.studentId] ?? null })));
    if (!enabled && n > 0) setConfirmHoliday(n);
    else void doSave();
  }

  function setAll(status: DbStatus) {
    if (enabled && status === "holiday") return;
    setDraft((d) => {
      const next = { ...d };
      for (const r of roster) {
        if (enabled && r.prev === "holiday") continue;
        if (!rowEditable(r.prev !== null, newRowsAllowed)) continue;
        if (!optionsForKind(r.kind).includes(status)) continue;
        const stays = status === "present" && notices.has(r.studentId) && draft[r.studentId] !== "present";
        if (stays) delete next[r.studentId];
        else next[r.studentId] = status;
      }
      return next;
    });
  }

  return { saving, saveMsg, setSaveMsg, confirmHoliday, setConfirmHoliday, doSave, requestSave, setAll };
}

export type AttendanceSaveState = ReturnType<typeof useAttendanceSave>;
