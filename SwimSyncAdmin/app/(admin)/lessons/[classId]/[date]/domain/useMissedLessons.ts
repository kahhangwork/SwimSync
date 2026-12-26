"use client";

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useLessonReview } from "@/components/LessonReview";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import { can } from "@/lib/permissions";
import { emailCreditNotes, readLessonWaivers, readUndoReasons, recordAbsenceMessage, undoAbsenceCharge } from "../dao/lessonDetail.rpc";
import { readDecisions, readLinkedStudents } from "../dao/missedLessons.repo";
import { readReviewHistory } from "../dao/lessonDetail.repo";
import { optionsForKind, type DbStatus } from "./lessonMarking";
import { removesCharge, sgInstant, type Decision } from "./missedLessons";
import type { LessonDetail } from "./useLessonDetail";
import type { LessonReviewEvent, RosterRow, SaveMsg } from "../types";

type Asking = { kind: "message" | "undo" | "waive" | "reverse" | "correct"; row: RosterRow; key: symbol };
const UNREACHABLE = "Could not reach the server. Reload to see whether this was saved.";

export function useMissedLessons(input: {
  classId: string;
  date: string;
  ld: Pick<LessonDetail, "sessionId" | "roster" | "reload" | "dirty">;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, ld, setSaveMsg } = input;
  const { sessionId, roster, reload } = ld;
  const { tenantId, userId, perms } = usePermissions();
  const { enabled, review } = useLessonReview();
  const canReview = enabled && (can(perms, "billing", "edit") || can(perms, "packages", "edit"));
  const canCorrect = enabled && !!sessionId && can(perms, "operations", "edit");
  const canReadHistory = enabled && can(perms, "billing", "edit") && can(perms, "packages", "edit");
  const key = useMemo(() => Symbol(), [tenantId, userId, sessionId, roster, enabled, canReview, canReadHistory]);
  const [history, setHistory] = useState<{ key: symbol; events?: LessonReviewEvent[] | null }>();
  const openHistory = useGuardedLoad(async isStale => {
    if (!canReadHistory || !tenantId || !sessionId) return;
    setHistory({ key });
    try {
      const events = await readReviewHistory(tenantId, sessionId);
      if (!isStale()) setHistory(current => current?.key === key ? { key, events } : current);
    } catch {
      if (!isStale()) setHistory(current => current?.key === key ? { key, events: null } : current);
    }
  });
  const [status, setStatus] = useState<{ key: symbol; waivers: Map<string, string>; linked: Set<string> }>();
  const [charging, setCharging] = useState(false);
  const [decisions, setDecisions] = useState<ReadonlyMap<string, Decision>>(new Map());
  const [failed, setFailed] = useState(false);
  const [request, setAsking] = useState<Asking | null>(null);
  const asking = request?.key === key ? request : null;
  const [receivedAt, setReceivedAt] = useState("");
  const [mark, setMark] = useState<DbStatus | "">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useGuardedLoad(async (isStale) => {
    if (!tenantId) return;
    if (enabled) {
      if (!sessionId) return;
      try {
        const [rows, list, linked] = await Promise.all([
          readDecisions(sessionId, true),
          canReview ? readLessonWaivers(tenantId, sessionId) : { data: [], count: 0, error: null },
          canReview ? readLinkedStudents(tenantId, roster.filter((r) => r.prev !== null).map((r) => r.studentId)) : new Set<string>(),
        ]);
        if (isStale()) return;
        if (rows.error || !rows.data || rows.count !== rows.data.length || list.error || !list.data || list.count !== list.data.length) {
          throw new Error("Incomplete lesson charges");
        }
        const waivers = new Map<string, string>();
        for (const w of list.data) {
          if (!w.student_id || !w.waiver_id || waivers.has(w.student_id)) throw new Error("Invalid waiver status");
          waivers.set(w.student_id, w.waiver_id);
        }
        const current = new Map(rows.data.map((d) => [d.student_id, { ...d, undone_reason: null }]));
        if (current.size !== rows.data.length) throw new Error("Duplicate lesson decisions");
        setDecisions(current);
        setStatus({ key, waivers, linked });
        setFailed(false);
      } catch {
        if (!isStale()) setFailed(true);
      }
      return;
    }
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
  }, [load, key]);

  function ask(kind: Asking["kind"], row: RosterRow) {
    if (kind === "correct" && (!canCorrect || row.prev === null || ld.dirty)) return;
    setAsking({ kind, row, key });
    setMark(kind === "correct" && row.prev !== "holiday" ? "holiday" : "");
    setReceivedAt("");
    setReason("");
    setProblem(null);
  }

  const asked = asking ? decisions.get(asking.row.studentId) : undefined;
  const needsReason = enabled || asking?.kind === "undo" || removesCharge(asked, receivedAt);
  const replacements = asking?.kind === "correct" ? optionsForKind(asking.row.kind).filter((s) => s !== "holiday") : [];
  const correctionReady = asking?.kind !== "correct" || (canCorrect && !!mark && (asking.row.prev === "holiday"
    ? mark !== "holiday" && replacements.includes(mark)
    : mark === "holiday"));
  const ready = (!needsReason || reason.trim() !== "") && (asking?.kind !== "message" || receivedAt !== "")
    && correctionReady && (!enabled || !ld.dirty);
  const waivers = canReview && status?.key === key && !failed ? status.waivers : null;
  const linked = waivers ? status?.linked : undefined;

  async function confirm() {
    if (!asking || busy || !ready) return;
    const { kind, row: { studentId } } = asking;
    if (kind === "waive" || kind === "reverse" || kind === "correct") {
      if (!sessionId || !enabled) return;
      const waiver = waivers?.get(studentId);
      if (kind !== "correct" && (!linked?.has(studentId) || (kind === "reverse") !== !!waiver)) return;
      setBusy(true);
      setProblem(null);
      const args = { session: sessionId, student: studentId, reason: reason.trim() };
      const result = await review(kind, kind === "correct" ? { ...args, status: mark } : waiver ? { ...args, waiver } : args);
      if (!result.confirmed) {
        setBusy(false);
        setProblem(result.error);
        return;
      }
      if (kind === "waive" || (kind === "correct" && mark === "holiday")) await emailCreditNotes(sessionId);
      setBusy(false);
      setAsking(null);
      setSaveMsg({ kind: "ok", text: kind === "correct" ? "Attendance corrected." : kind === "waive" ? "Charge waived." : "Waiver reversed." });
      reload();
      return;
    }
    if (enabled) return;
    setBusy(true);
    setProblem(null);
    let failure: string | null = null;
    try {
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
    history: canReadHistory && tenantId && sessionId ? {
      open: history?.key === key, events: history?.key === key ? history.events : undefined,
      show: openHistory, close: () => setHistory(undefined),
    } : null,
    perms, enabled, charging, waivers, decisions: enabled && (failed || status?.key !== key) ? new Map<string, Decision>() : decisions,
    failed, asking, asked, ask, close: () => setAsking(null),
    receivedAt, setReceivedAt, reason, setReason, needsReason, busy, problem, confirm,
    ready, canCorrect, mark, setMark, replacements, linked,
  };
}

export type MissedLessonsState = ReturnType<typeof useMissedLessons>;
