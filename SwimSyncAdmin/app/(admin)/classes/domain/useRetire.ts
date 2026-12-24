import { useState } from "react";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow, Coach } from "../types";

export function useRetire(load: () => void, coaches: readonly Coach[]) {
  const [retireFor, setRetireFor] = useState<ClassRow | null>(null);
  const [retireSaving, setRetireSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [retireError, setRetireError] = useState<string | null>(null);

  async function handleRetire() {
    if (!retireFor) return;
    setRetireSaving(true);
    setRetireError(null);

    const { error } = await rpc.deactivateClass({
      p_class_id: retireFor.id,
    });

    setRetireSaving(false);
    if (error) {
      setRetireError(error.message);
      return;
    }
    setRetireFor(null);
    load();
  }

  async function handleRestore(cls: ClassRow) {
    if (restoringId) return;
    setRestoringId(cls.id);
    setRetireError(null);

    const { error } = await rpc.reactivateClass({
      p_class_id: cls.id,
    });

    setRestoringId(null);
    if (error) {
      setRetireError(`Could not restore ${cls.title}: ${error.message}`);
      return;
    }
    if (coaches.some((c) => c.id === cls.coach_id && c.disabled)) {
      setRetireError(`${cls.title} is restored, but its coach is disabled. Press More actions, then Edit, and change the coach.`);
    }
    load();
  }

  return {
    retireFor,
    setRetireFor,
    retireSaving,
    restoringId,
    retireError,
    setRetireError,
    handleRetire,
    handleRestore,
  };
}
