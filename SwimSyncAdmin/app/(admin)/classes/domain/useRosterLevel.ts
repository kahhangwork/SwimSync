import { useState } from "react";
import * as repo from "../dao/classes.repo";

export function useRosterLevel(onDone: () => Promise<void> | void) {
  const [levels, setLevels] = useState<{ id: string; label: string }[]>([]);
  const [savingFor, setSavingFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadLevels() {
    const { data } = await repo.fetchLevels();
    setLevels(data ?? []);
  }

  async function setLevel(studentId: string, fullName: string, levelId: string | null, currentLevel: string | null) {
    setSavingFor(studentId);
    setError(null);
    const { error: err } = await repo.updateStudentLevel(studentId, levelId, currentLevel);
    if (err) {
      setSavingFor(null);
      setError(
        err.code === "23514"
          ? "That level belongs to a different business."
          : `Could not update ${fullName}'s level. Reload before trying again.`
      );
      return;
    }
    try {
      await onDone();
    } finally {
      setSavingFor(null);
    }
  }

  return { levels, savingFor, error, loadLevels, setLevel, clearError: () => setError(null) };
}

export type RosterLevelState = ReturnType<typeof useRosterLevel>;
