import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { loadOverview } from "../dao/platform.rpc";
import type { StrandedParent, TenantRow } from "../types";

export function useTenants() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [stranded, setStranded] = useState<StrandedParent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [strandedError, setStrandedError] = useState<string | null>(null);

  const load = useGuardedLoad(async isStale => {
    try {
      const [overview, parents] = await loadOverview();
      if (isStale()) return;
      if (overview.error || !overview.data) throw new Error(overview.error?.message || "Incomplete overview");
      setLoadError(null);
      setTenants(overview.data as TenantRow[]);
      setStrandedError(parents.error?.message || (!parents.data ? "Incomplete parent list" : null));
      setStranded(parents.error ? [] : (parents.data ?? []) as StrandedParent[]);
    } catch (cause) {
      if (isStale()) return;
      setTenants([]);
      setStranded([]);
      setStrandedError(null);
      setLoadError(cause instanceof Error ? cause.message : "Please try again.");
    }
  });

  return { tenants, stranded, loadError, strandedError, load };
}
