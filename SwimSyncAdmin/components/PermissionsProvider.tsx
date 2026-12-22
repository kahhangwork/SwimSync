"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { NO_ACCESS, permissionsFromRows, type Permissions } from "@/lib/permissions";

export type PermissionsState = {
  status: "loading" | "ready";
  userId: string | null;
  tenantId: string | null;
  isOwner: boolean;
  perms: Permissions;
};

const LOADING: PermissionsState = {
  status: "loading",
  userId: null,
  tenantId: null,
  isOwner: false,
  perms: { levels: NO_ACCESS },
};

const PermissionsContext = createContext<PermissionsState>(LOADING);

export function PermissionsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PermissionsState>(LOADING);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", auth.user.id)
        .maybeSingle();
      const tenantId = (profile?.tenant_id as string | null) ?? null;
      if (!tenantId) {
        if (!cancelled) setState({ status: "ready", userId: auth.user.id, tenantId: null, isOwner: false, perms: { levels: NO_ACCESS } });
        return;
      }
      const [{ data: rows }, { data: tenant }] = await Promise.all([
        supabase.rpc("my_admin_permissions", { p_tenant: tenantId }),
        supabase.from("tenants").select("owner_profile_id").eq("id", tenantId).maybeSingle(),
      ]);
      if (cancelled) return;
      setState({
        status: "ready",
        userId: auth.user.id,
        tenantId,
        isOwner: tenant?.owner_profile_id === auth.user.id,
        perms: permissionsFromRows(rows as { area: string; level: string }[] | null),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return <PermissionsContext.Provider value={state}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): PermissionsState {
  return useContext(PermissionsContext);
}
