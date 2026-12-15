import { useState } from "react";
import * as rpc from "../dao/classes.rpc";

export interface RemoveTarget {
  studentId: string;
  fullName: string;
  classId: string;
  classTitle: string;
  otherClasses: number;
}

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
