import { useState } from "react";
import * as rpc from "../dao/classes.rpc";

export interface RemoveTarget {
  studentId: string;
  fullName: string;
  classId: string;
  classTitle: string;
  /** Active enrolments in OTHER classes — 0 means they return to Unassigned. */
  otherClasses: number;
}

/**
 * "Remove" beside an ENROLLED child in the class roster drawer (2026-12-11 —
 * the user went to the class to remove a child, not to the child). It closes
 * the enrolment through close_student_enrolment, exactly as the Students page
 * does; every rule stays in the RPC and a refusal is shown verbatim.
 *
 * Enrolled children only: a trial guest is not on the class, and the drawer
 * still offers no way to ADD anyone (PRD §7.17).
 */
export function useRemoveFromClass(onDone: () => Promise<void> | void) {
  const [target, setTarget] = useState<RemoveTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(t: RemoveTarget) {
    setTarget(t);
    setError(null);
  }

  function close() {
    setTarget(null);
    setError(null);
  }

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError(null);
    const { error: err } = await rpc.removeFromClass(target.studentId, target.classId);
    setBusy(false);
    if (err) {
      setError(`Could not remove ${target.fullName}: ${err}`);
      return;
    }
    setTarget(null);
    await onDone();
  }

  return { target, busy, error, open, close, confirm };
}

export type RemoveFromClassState = ReturnType<typeof useRemoveFromClass>;
