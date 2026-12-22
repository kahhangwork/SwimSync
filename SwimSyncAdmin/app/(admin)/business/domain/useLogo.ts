import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import { changeLogo, readLogo, type LogoChange } from "./logo";

export function useLogo() {
  const { tenantId, perms } = usePermissions();
  const canEdit = can(perms, "profile", "edit");
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [working, setWorking] = useState<"upload" | "remove" | null>(null);
  const busy = useRef(false);

  const run = useGuardedLoad(async (isStale, tenant: string, change: LogoChange | null) => {
    busy.current = change !== null;
    setError(null);
    setWorking(change && (change === "remove" ? "remove" : "upload"));
    if (!change) {
      setStatus("loading");
      setUploaded(null);
      const now = await readLogo(tenant);
      if (isStale()) return;
      setUrl(now?.url ?? null);
      setStatus(now ? "ready" : "failed");
      return;
    }
    const result = await changeLogo(tenant, change);
    if (isStale()) return;
    busy.current = false;
    setWorking(null);
    if ("error" in result) {
      setError(result.error);
      setUploaded(result.uploaded ?? null);
    } else {
      setUrl(result.url);
      setUploaded(null);
    }
  });

  useEffect(() => {
    if (tenantId) void run(tenantId, null);
  }, [run, tenantId]);

  const start = async (change: LogoChange) => {
    if (tenantId && canEdit && status === "ready" && !busy.current) await run(tenantId, change);
  };

  return {
    status,
    url,
    error,
    working,
    canEdit,
    upload: (file: File) => start({ file }),
    remove: () => start("remove"),
    tryAgain: uploaded ? () => start({ url: uploaded }) : null,
    reload: async () => {
      if (tenantId) await run(tenantId, null);
    },
  };
}
