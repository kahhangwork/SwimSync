import { useState } from "react";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow } from "../types";

export function useRetire(load: () => Promise<void>) {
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
    await load();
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
    await load();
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
