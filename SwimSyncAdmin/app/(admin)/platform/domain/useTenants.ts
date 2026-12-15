
import { useState } from "react";
import { loadOverview } from "../dao/platform.rpc";
import type { StrandedParent, TenantRow } from "../types";

export function useTenants() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [stranded, setStranded] = useState<StrandedParent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function load() {
    const [overview, strandedRes] = await loadOverview();
    if (overview.error) {
      setLoadError(overview.error.message);
      return;
    }
    setLoadError(null);
    setTenants((overview.data ?? []) as TenantRow[]);
    setStranded((strandedRes.data ?? []) as StrandedParent[]);
  }

  return { tenants, stranded, loadError, load };
}
