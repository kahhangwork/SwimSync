import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import type { SetupStep, StepKey } from "../types";
import { loadSteps, markNotUsed } from "./setupSteps";

export function useSetup(tick = 0): SetupStep[] | null {
  const { tenantId, perms } = usePermissions();
  const [steps, setSteps] = useState<SetupStep[] | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void loadSteps(tenantId, perms).then((next) => {
      if (!stale) setSteps(next);
    });
    return () => {
      stale = true;
    };
  }, [tenantId, perms, tick]);

  return steps;
}

export function useSetupChecklist() {
  const { tenantId, perms } = usePermissions();
  const [saves, setSaves] = useState(0);
  const [saving, setSaving] = useState<StepKey | null>(null);
  const [problem, setProblem] = useState<StepKey | null>(null);
  const steps = useSetup(saves);

  async function skip(key: StepKey, notUsed: boolean) {
    if (!tenantId || saving) return;
    setSaving(key);
    setProblem(null);
    const saved = await markNotUsed(tenantId, key, notUsed);
    setSaving(null);
    if (saved) setSaves((n) => n + 1);
    else setProblem(key);
  }

  return { steps, saving, problem, skip: can(perms, "profile", "edit") ? skip : null };
}

export type SetupChecklist = ReturnType<typeof useSetupChecklist>;
