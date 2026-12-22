import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { toSummary } from "./summaryRow";
import * as repo from "../dao/accounting.repo";
import * as rpc from "../dao/accounting.rpc";
import type { Summary } from "../types";

export function useAccounting() {
  const [ownerKnown, setIsOwner] = useState<boolean | null>(null);
  const { status: permsStatus, perms } = usePermissions();
  const isOwner: boolean | null =
    ownerKnown === true ? true
    : ownerKnown === null || permsStatus === "loading" ? null
    : can(perms, "accounting", "view");
  const [tenantId, setTenantId] = useState<string | null>(null);

  const [months, setMonths] = useState<string[]>([]);
  const [monthsLoaded, setMonthsLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    (async () => {
      const { data: auth, error: authErr } = await repo.getAuthUser();
      if (authErr) {
        if (!stale) setError("Could not verify your account. Reload to retry.");
        return;
      }
      const myId = auth.user?.id ?? null;
      const { data: tenants, error: tErr } = await repo.loadTenants();
      if (tErr) {
        if (!stale) setError("Could not load the business. Reload to retry.");
        return;
      }
      if (stale) return;
      const t = (tenants ?? [])[0];
      setTenantId(t?.id ?? null);
      setIsOwner(!!myId && !!t && t.owner_profile_id === myId);
    })();
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    if (isOwner !== true || !tenantId) return;
    let stale = false;
    (async () => {
      const { data, error: e } = await rpc.accountingMonths({
        p_tenant: tenantId,
      });
      if (stale) return;
      if (e) {
        setError(e.message);
        setMonthsLoaded(true);
        return;
      }
      const list = (data ?? []).map((r: { billing_month: string }) => r.billing_month);
      setMonths(list);
      setMonthsLoaded(true);
      setSelected((cur) => cur ?? list[0] ?? null);
    })();
    return () => {
      stale = true;
    };
  }, [isOwner, tenantId]);

  useEffect(() => {
    if (isOwner !== true || !tenantId || !selected) return;
    let stale = false;
    setLoadingSummary(true);
    setError(null);
    (async () => {
      const { data, error: e } = await rpc.accountingSummary({
        p_tenant: tenantId,
        p_month: selected,
      });
      if (stale) return;
      if (e) {
        setError(e.message);
        setSummary(null);
      } else {
        const row = (data ?? [])[0];
        setSummary(toSummary(row));
      }
      setLoadingSummary(false);
    })();
    return () => {
      stale = true;
    };
  }, [isOwner, tenantId, selected]);

  return {
    isOwner,
    canOpenInvoices: can(perms, "billing", "view"),
    months,
    monthsLoaded,
    selected,
    setSelected,
    summary,
    loadingSummary,
    error,
  };
}
