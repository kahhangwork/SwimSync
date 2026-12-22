import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import type { SetupStep } from "../types";
import { loadSteps } from "./setupSteps";

export function useSetup(withOptional: boolean, tick = 0): SetupStep[] | null {
  const { tenantId, perms } = usePermissions();
  const [steps, setSteps] = useState<SetupStep[] | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void loadSteps(tenantId, perms, withOptional).then((next) => {
      if (!stale) setSteps(next);
    });
    return () => {
      stale = true;
    };
  }, [tenantId, perms, withOptional, tick]);

  return steps;
}
