import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { loadJoinCode } from "../dao/parents.repo";

export function useJoinCode() {
  const { tenantId, perms } = usePermissions();
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void (async () => {
      const { data, error } = await loadJoinCode(tenantId);
      if (stale) return;
      setCode(error ? null : data.join_code);
      setFailed(!!error);
    })();
    return () => {
      stale = true;
    };
  }, [tenantId]);

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return { code, failed, copy, copyCode, showSettings: can(perms, "profile", "view") };
}
