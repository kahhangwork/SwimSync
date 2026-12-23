"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { recordAbsenceNotice, withdrawAbsenceNotice } from "../dao/lessonDetail.rpc";
import type { LessonDetail } from "./useLessonDetail";
import type { RosterRow, SaveMsg } from "../types";

type Reply = { error: { message: string; code?: string } | null };

const UNREACHABLE = "Could not reach the server. Reload to see whether this was saved.";

export function useAbsenceNotices(input: {
  classId: string;
  date: string;
  ld: Pick<LessonDetail, "notices" | "refreshNotices" | "roster">;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, ld, setSaveMsg } = input;
  const { perms } = usePermissions();
  const canRecord = can(perms, "operations", "edit");
  const [noticeBusy, setNoticeBusy] = useState(false);

  async function send(row: RosterRow, call: () => PromiseLike<Reply>, saved: string) {
    if (noticeBusy) return;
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
    if (failure) setSaveMsg({ kind: "error", text: failure });
    else if (!current) setSaveMsg({ kind: "error", text: "Saved, but this page could not update. Reload it." });
    else {
      const others = ld.roster.filter((r) => r.studentId !== row.studentId && r.prev === null && current.has(r.studentId) && !ld.notices.has(r.studentId));
      const also = others.length > 0 ? ` The school was also just told that ${others.map((r) => r.name).join(", ")} can’t come, so Absent is filled in.` : "";
      setSaveMsg({ kind: "ok", text: saved + also });
    }
  }

  function recordNotice(row: RosterRow) {
    return send(
      row,
      () => recordAbsenceNotice(row.studentId, classId, date),
      "Saved. The coach and the parent can see it.",
    );
  }

  function undoNotice(row: RosterRow) {
    const notice = ld.notices.get(row.studentId);
    if (!notice) return;
    return send(row, () => withdrawAbsenceNotice(notice.id), "Removed.");
  }

  return { canRecord, noticeBusy, recordNotice, undoNotice };
}

export type AbsenceNoticesState = ReturnType<typeof useAbsenceNotices>;
