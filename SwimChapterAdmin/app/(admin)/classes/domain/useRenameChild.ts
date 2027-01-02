import { useState } from "react";
import * as rpc from "../dao/classes.rpc";

export interface RenameTarget {
  studentId: string;
  fullName: string;
}

export function useRenameChild(onDone: () => Promise<void> | void) {
  const [target, setTarget] = useState<RenameTarget | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(t: RenameTarget) {
    setTarget(t);
    setName(t.fullName);
    setError(null);
  }

  function close() {
    setTarget(null);
    setError(null);
  }

  async function save() {
    if (!target) return;
    const next = name.trim();
    if (next === "") {
      setError("Enter a name.");
      return;
    }
    if (next === target.fullName) {
      close();
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await rpc.renameStudent({
      p_student_id: target.studentId,
      p_new_name: next,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setTarget(null);
    await onDone();
  }

  return { target, name, setName, busy, error, open, close, save };
}

export type RenameChildState = ReturnType<typeof useRenameChild>;
