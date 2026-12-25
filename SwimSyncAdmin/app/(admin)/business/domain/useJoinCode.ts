import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import { loadJoinCode } from "../dao/business.repo";
import { regenerateJoinCode } from "../dao/business.rpc";

async function makeCode(tenant: string): Promise<{ made: string } | { refusal: string }> {
  try {
    const { data, error, status } = await regenerateJoinCode(tenant);
    if (status === 0) return { refusal: "the connection was lost" };
    return data && !error ? { made: data } : { refusal: error?.message || "no code came back" };
  } catch {
    return { refusal: "the connection was lost" };
  }
}

async function readCode(tenant: string): Promise<string | null> {
  try {
    const { data, error } = await loadJoinCode(tenant);
    return error ? null : data.join_code;
  } catch {
    return null;
  }
}

export function useJoinCode() {
  const { tenantId, perms } = usePermissions();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const run = useGuardedLoad(async (isStale, tenant: string, renew: boolean) => {
    setRegenerating(renew);
    setError(null);
    if (!renew) setCode(null);
    const before = renew ? await readCode(tenant) : null;
    if (isStale()) return;
    if (before !== null && before !== code) {
      setRegenerating(false);
      setCode(before);
      setError("Someone already replaced the code. This is the new one.");
      return;
    }
    const result = renew ? await makeCode(tenant) : null;
    const now = result && "made" in result ? result.made : await readCode(tenant);
    if (isStale()) return;
    setRegenerating(false);
    setCode(now);
    if (now === null) {
      setError(renew ? "The join code is not confirmed. A new one may have been made." : "Could not load the join code.");
    } else if (result && "refusal" in result && now === code) {
      setError(`Could not make a new code: ${result.refusal}`);
    }
  });

  useEffect(() => {
    if (tenantId) void run(tenantId, false);
  }, [run, tenantId]);

  const start = async (renew: boolean) => {
    if (tenantId && !regenerating) await run(tenantId, renew);
  };

  return {
    code,
    error,
    regenerating,
    regenerate: () => start(true),
    retry: () => start(false),
    canEdit: can(perms, "profile", "edit"),
  };
}
