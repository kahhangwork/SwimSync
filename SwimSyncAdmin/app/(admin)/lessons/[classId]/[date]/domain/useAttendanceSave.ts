"use client";


import { useState, type Dispatch, type SetStateAction } from "react";
import { supabaseSaveDeps } from "../dao/lessonDetail.save";
import { saveAdminAttendance, type SaveEntry } from "./adminAttendanceSave";
import { holidayTransitions, optionsForKind, rowEditable, type DbStatus } from "./lessonMarking";
import type { ClassInfo, RosterRow, SaveMsg } from "../types";

export function useAttendanceSave(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  actorId: string | null;
  sessionId: string | null;
  roster: RosterRow[];
  draft: Record<string, DbStatus | null>;
  setDraft: Dispatch<SetStateAction<Record<string, DbStatus | null>>>;
  newRowsAllowed: boolean;
  reload: () => void;
}) {
  const { classId, date, cls, actorId, sessionId, roster, draft, setDraft, newRowsAllowed, reload } = input;
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<SaveMsg>(null);
  const [confirmHoliday, setConfirmHoliday] = useState<number | null>(null);

  async function doSave() {
    if (!cls || !actorId) return;
    setSaving(true);
    setSaveMsg(null);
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
        next[r.studentId] = status;
      }
      return next;
    });
  }

  return { saving, saveMsg, setSaveMsg, confirmHoliday, setConfirmHoliday, doSave, requestSave, setAll };
}

export type AttendanceSaveState = ReturnType<typeof useAttendanceSave>;
