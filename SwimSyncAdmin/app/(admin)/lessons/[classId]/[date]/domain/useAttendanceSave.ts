"use client";


import { useState, type Dispatch, type SetStateAction } from "react";
import { loadMarkedAmong } from "../dao/lessonDetail.repo";
import { supabaseSaveDeps } from "../dao/lessonDetail.save";
import { saveAdminAttendance, type SaveEntry } from "./adminAttendanceSave";
import { holidayTransitions, optionsForKind, rowEditable, type DbStatus } from "./lessonMarking";
import type { ClassInfo, Marks, Notices, RosterRow, SaveMsg } from "../types";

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
  draft: Marks;
  setDraft: Dispatch<SetStateAction<Marks>>;
  newRowsAllowed: boolean;
  reload: () => void;
}) {
  const { classId, date, cls, actorId, sessionId, roster, labels, notices, refreshNotices, draft, setDraft, newRowsAllowed, reload } = input;
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<SaveMsg>(null);
  const [confirmHoliday, setConfirmHoliday] = useState<number | null>(null);

  async function whyNotSave(): Promise<string | null> {
    const fresh = roster.filter((r) => r.prev === null && draft[r.studentId]);
    if (fresh.length === 0) return null;
    const current = await refreshNotices();
    if (!current) return "Could not check for messages from parents, so nothing was saved. Try again.";
    const names = (rows: RosterRow[]) => rows.map((r) => labels.get(r.studentId) ?? r.name).join(", ");
    const filled = fresh.filter((r) => draft[r.studentId] === "absent" && notices.has(r.studentId));
    const gone = filled.filter((r) => !current.has(r.studentId));
    const news = fresh.filter((r) => draft[r.studentId] !== "absent" && !notices.has(r.studentId) && current.has(r.studentId));
    const changes = [
      gone.length > 0 && `The message about ${names(gone)} was taken back.`,
      news.length > 0 && `The school has just been told that ${names(news)} can’t come, so Absent is filled in.`,
    ].filter(Boolean);
    if (changes.length > 0) return `Nothing was saved. ${changes.join(" ")} Check the marks, then save again.`;
    if (filled.length === 0) return null;
    const { data: marked } = await loadMarkedAmong(classId, date, filled.map((r) => r.studentId));
    if (!marked) return "Could not check whether someone has already marked this lesson, so nothing was saved. Try again.";
    const taken = filled.filter((r) => marked.some((m) => m.student_id === r.studentId));
    return taken.length === 0 ? null : `Nothing was saved. Someone has already marked ${names(taken)}. Reload the page to see it.`;
  }

  async function doSave() {
    if (!cls || !actorId) return;
    setSaving(true);
    setSaveMsg(null);
    const refusal = await whyNotSave();
    if (refusal) {
      setSaving(false);
      setSaveMsg({ kind: "error", text: refusal });
      return;
    }
    const entries: SaveEntry[] = roster
      .filter((r) => draft[r.studentId] !== null && draft[r.studentId] !== undefined)
      .map((r) => ({ studentId: r.studentId, status: draft[r.studentId] as DbStatus, prevStatus: r.prev }));
    const res = await saveAdminAttendance({ deps: supabaseSaveDeps(), classId, date, actorProfileId: actorId, knownSessionId: sessionId, entries });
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
