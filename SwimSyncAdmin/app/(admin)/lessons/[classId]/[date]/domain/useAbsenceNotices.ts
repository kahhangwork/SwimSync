"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useLessonReview } from "@/components/LessonReview";
import { can } from "@/lib/permissions";
import { recordAbsenceNotice, withdrawAbsenceNotice } from "../dao/lessonDetail.rpc";
import type { LessonDetail } from "./useLessonDetail";
import { newlyTold } from "./lessonDetailRows";
import type { RosterRow, SaveMsg } from "../types";

type Reply = { error: { message: string; code?: string } | null };

const UNREACHABLE = "Could not reach the server. Reload to see whether this was saved.";

export function useAbsenceNotices(input: {
  classId: string;
  date: string;
  ld: Pick<LessonDetail, "notices" | "refreshNotices" | "fillsAbsent" | "roster" | "table">;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, ld, setSaveMsg } = input;
  const { perms } = usePermissions();
  const { enabled } = useLessonReview();
  const canEdit = can(perms, "operations", "edit");
  const canRecord = !enabled && canEdit;
  const canWithdraw = (row: RosterRow) => canEdit && row.prev === null &&
    (!enabled || ld.notices.get(row.studentId)?.source === "school");
  const [noticeBusy, setNoticeBusy] = useState(false);

  async function send(row: RosterRow, call: () => PromiseLike<Reply>, saved: string) {
    if (!canEdit || noticeBusy) return;
    setNoticeBusy(true);
    setSaveMsg(null);
    let failure: string | null = null;
    try {
      const { error } = await call();
      if (error) failure = error.code ? `Not saved: ${error.message}.` : UNREACHABLE;
    } catch {
      failure = UNREACHABLE;
    }
    const current = await ld.refreshNotices();
    setNoticeBusy(false);
    const others = !current ? [] : ld.roster.filter((r) => (failure || r.studentId !== row.studentId) && r.prev === null && newlyTold(ld.notices, current).has(r.studentId));
    const back = !current ? [] : ld.roster.filter((r) =>
      (failure === UNREACHABLE || r.studentId !== row.studentId) && r.prev === null && ld.notices.has(r.studentId) && !current.has(r.studentId));
    const names = (rows: RosterRow[]) => rows.map((r) => ld.table.labels.get(r.studentId) ?? r.name).join(", ");
    const taken = back.length > 0 ? ` The message about ${names(back)} was also taken back.` : "";
    const also = taken + (others.length > 0 ? ` The school was also just told that ${names(others)} can’t come${ld.fillsAbsent ? ", so Absent is filled in" : ""}.` : "");
    if (failure) setSaveMsg({ kind: "error", text: failure + also });
    else if (!current) setSaveMsg({ kind: "error", text: "Saved, but this page could not update. Reload it." });
    else setSaveMsg({ kind: "ok", text: saved + also });
  }

  function recordNotice(row: RosterRow) {
    if (!canRecord) return;
    return send(
      row,
      () => recordAbsenceNotice(row.studentId, classId, date),
      "Saved. The coach and the parent can see it.",
    );
  }

  function undoNotice(row: RosterRow) {
    const notice = ld.notices.get(row.studentId);
    if (!notice || !canWithdraw(row)) return;
    return send(row, () => withdrawAbsenceNotice(notice.id), "Removed.");
  }

  return { canRecord, canWithdraw, noticeBusy, recordNotice, undoNotice };
}

export type AbsenceNoticesState = ReturnType<typeof useAbsenceNotices>;
