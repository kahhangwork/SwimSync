import { useEffect, useState } from "react";
import { loadTenant } from "../dao/dashboard.repo";
import type { DashboardAccess } from "./useDashboardAccess";

export function useJoinCode({ tenantId }: DashboardAccess) {
  const [tenant, setTenant] = useState<{ join_code: string } | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void (async () => {
      const { data } = await loadTenant(tenantId);
      if (!stale) setTenant(data);
    })();
    return () => {
      stale = true;
    };
  }, [tenantId]);

  async function copyCode() {
    if (!tenant) return;
    try {
      await navigator.clipboard.writeText(tenant.join_code);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return { tenant, copy, copyCode };
}
