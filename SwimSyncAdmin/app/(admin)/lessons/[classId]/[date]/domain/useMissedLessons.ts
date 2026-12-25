"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import { emailCreditNotes, readUndoReasons, recordAbsenceMessage, undoAbsenceCharge } from "../dao/lessonDetail.rpc";
import { readDecisions } from "../dao/missedLessons.repo";
import { removesCharge, sgInstant, type Decision } from "./missedLessons";
import type { LessonDetail } from "./useLessonDetail";
import type { RosterRow, SaveMsg } from "../types";

type Asking = { kind: "message" | "undo"; row: RosterRow };
const UNREACHABLE = "Could not reach the server. Reload to see whether this was saved.";

export function useMissedLessons(input: {
  classId: string;
  date: string;
  ld: Pick<LessonDetail, "sessionId" | "roster" | "reload">;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, ld, setSaveMsg } = input;
  const { sessionId, roster, reload } = ld;
  const { tenantId, perms } = usePermissions();
  const [charging, setCharging] = useState(false);
  const [decisions, setDecisions] = useState<ReadonlyMap<string, Decision>>(new Map());
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [receivedAt, setReceivedAt] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useGuardedLoad(async (isStale) => {
    if (!tenantId) return;
    const [terms, rows] = await Promise.all([readChargeTerms(tenantId), sessionId ? readDecisions(sessionId) : { data: [], error: null }]);
    if (isStale()) return;
    const undone = sessionId && rows.data?.some((d) => d.reason === "undone") ? await readUndoReasons(sessionId) : { data: [], error: null };
    if (isStale()) return;
    const reasons = new Map((undone.data ?? []).map((u) => [u.student_id, u.undone_reason]));
    setFailed(!!terms.error || !!rows.error || !!undone.error);
    setCharging(terms.data?.enabled ?? false);
    setDecisions(new Map((rows.data ?? []).map((d) => [d.student_id, { ...d, undone_reason: reasons.get(d.student_id) ?? null }])));
  });

  useEffect(() => {
    void load();
  }, [load, tenantId, sessionId, roster]);

  function ask(kind: Asking["kind"], row: RosterRow) {
    setAsking({ kind, row });
    setReceivedAt("");
    setReason("");
    setProblem(null);
  }

  const asked = asking ? decisions.get(asking.row.studentId) : undefined;
  const needsReason = asking?.kind === "undo" || removesCharge(asked, receivedAt);

  async function confirm() {
    if (!asking || busy) return;
    setBusy(true);
    setProblem(null);
    let failure: string | null = null;
    try {
      const { studentId } = asking.row;
      const { error } = asking.kind === "undo"
        ? await undoAbsenceCharge(sessionId!, studentId, reason.trim())
        : await recordAbsenceMessage(studentId, classId, date, sgInstant(receivedAt), reason.trim());
      if (error) failure = error.code ? `Not saved: ${error.message}.` : UNREACHABLE;
    } catch {
      failure = UNREACHABLE;
    }
    if (failure) {
      setBusy(false);
      setProblem(failure);
      return;
    }
    if (needsReason && sessionId) await emailCreditNotes(sessionId);
    setBusy(false);
    setAsking(null);
    setSaveMsg({ kind: "ok", text: asking.kind === "undo" ? "The charge was removed." : "Message time saved." });
    reload();
  }

  return {
    perms, charging, decisions, failed, asking, asked, ask, close: () => setAsking(null),
    receivedAt, setReceivedAt, reason, setReason, needsReason, busy, problem, confirm,
    ready: (!needsReason || reason.trim() !== "") && (asking?.kind === "undo" || receivedAt !== ""),
  };
}

export type MissedLessonsState = ReturnType<typeof useMissedLessons>;
