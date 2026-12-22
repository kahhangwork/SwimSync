import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import { loadJoinCode } from "../dao/business.repo";
import { regenerateJoinCode } from "../dao/business.rpc";

export function useJoinCode() {
  const { tenantId, perms } = usePermissions();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const load = useGuardedLoad(async (isStale, tenant: string) => {
    const { data, error: failed } = await loadJoinCode(tenant);
    if (isStale()) return;
    if (failed || !data) setError("Could not load the join code. Reload to try again.");
    else setCode(data.join_code);
  });

  useEffect(() => {
    if (tenantId) void load(tenantId);
  }, [load, tenantId]);

  async function regenerate() {
    if (!tenantId) return;
    setRegenerating(true);
    setError(null);
    const { data, error: failed } = await regenerateJoinCode(tenantId);
    setRegenerating(false);
    if (failed || !data) return setError(`Could not make a new code: ${failed?.message ?? "no code came back"}`);
    setCode(data);
  }

  return { code, error, regenerating, regenerate, canEdit: can(perms, "profile", "edit") };
}
