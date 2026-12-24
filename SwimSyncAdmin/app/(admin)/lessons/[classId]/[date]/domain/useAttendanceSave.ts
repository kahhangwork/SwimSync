"use client";


import { useState, type Dispatch, type SetStateAction } from "react";
import type { MarkNowRow } from "../dao/lessonDetail.repo";
import type { MarksNow } from "./useLessonDetail";
import { supabaseSaveDeps } from "../dao/lessonDetail.save";
import { saveAdminAttendance, type SaveEntry } from "./adminAttendanceSave";
import { holidayTransitions, optionsForKind, rowEditable, type DbStatus } from "./lessonMarking";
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
  refreshNotices: () => Promise<Notices | null>;
  refreshMarks: (sessionId: string) => Promise<MarksNow | null>;
  draft: Marks;
  setDraft: Dispatch<SetStateAction<Marks>>;
  newRowsAllowed: boolean;
  reload: () => void;
}) {
  const { classId, date, cls, actorId, sessionId, roster, labels, notices, refreshNotices, refreshMarks, draft, setDraft, newRowsAllowed, reload } = input;
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<SaveMsg>(null);
  const [confirmHoliday, setConfirmHoliday] = useState<number | null>(null);

  async function whatChanged(sid: string, refusal: string, code: string | undefined): Promise<string> {
    const [current, now] = await Promise.all([refreshNotices(), refreshMarks(sid)]);
    if (!current || !now) return `${refusal} This page could not update, so reload it first.`;
    const { marks } = now;
    const gone = now.gone.filter((r) => !refusal.includes(r.name));
    const names = (rows: RosterRow[]) => rows.map((r) => labels.get(r.studentId) ?? r.name).join(", ");
    const changed = roster.filter((r) => (marks.get(r.studentId)?.status ?? null) !== r.prev);
    const maker = (r: RosterRow) => lastChangedBy(marks.get(r.studentId));
    const makers = [...new Map(changed.map((r) => [maker(r)?.id, maker(r)])).values()];
    const fresh = roster.filter((r) => r.prev === null && draft[r.studentId] && !marks.has(r.studentId) && !now.gone.includes(r));
    const takenBack = fresh.filter((r) => notices.has(r.studentId) && !current.has(r.studentId));
    const news = fresh.filter((r) => current.has(r.studentId) && current.get(r.studentId)?.id !== notices.get(r.studentId)?.id);
    const filled = news.filter((r) => draft[r.studentId] !== "absent");
    const away = news.filter((r) => draft[r.studentId] === "absent");
    const changes = [
      ...makers.map((by) => {
        const theirs = changed.filter((r) => maker(r)?.id === by?.id);
        if (!by) return `The saved mark for ${names(theirs)} was removed.`;
        return `${by.id === actorId ? "You" : by.name} marked ${names(theirs)} while this page was open. The new marks are shown.`;
      }),
      gone.length > 0 && `${names(gone)} is off the list, because the booking was cancelled.`,
      takenBack.length > 0 && `The message about ${names(takenBack)} was taken back.`,
      filled.length > 0 && `The school has just been told that ${names(filled)} can’t come, so Absent is filled in.`,
      away.length > 0 && `The school has just been told that ${names(away)} can’t come.`,
    ].filter(Boolean);
    const said = code === "TR003" ? refusal : "Nothing was saved.";
    return changes.length > 0 ? `${said} ${changes.join(" ")} Check the marks, then save again.` : refusal;
  }

  async function doSave() {
    if (!cls || !actorId) return;
    setSaving(true);
    setSaveMsg(null);
    const entries: SaveEntry[] = roster
      .filter((r) => draft[r.studentId] !== null && draft[r.studentId] !== undefined)
      .map((r) => ({ studentId: r.studentId, status: draft[r.studentId] as DbStatus, prevStatus: r.prev, notice: notices.get(r.studentId)?.id ?? null }));
    const res = await saveAdminAttendance({ deps: supabaseSaveDeps(), classId, date, actorProfileId: actorId, knownSessionId: sessionId, entries });
    if (!res.ok && res.step === "changed") {
      setSaveMsg({ kind: "error", text: await whatChanged(res.sessionId, res.message, res.code) });
      setSaving(false);
      return;
    }
    setSaving(false);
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
    if (n > 0) setConfirmHoliday(n);
    else void doSave();
  }

  function setAll(status: DbStatus) {
    setDraft((d) => {
      const next = { ...d };
      for (const r of roster) {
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
