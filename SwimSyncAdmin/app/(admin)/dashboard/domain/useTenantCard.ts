import { useEffect, useState } from "react";
import {
  getAuthUser,
  loadProfileTenantId,
  loadTenant,
  renameTenant,
} from "../dao/dashboard.repo";
import { regenerateJoinCode } from "../dao/dashboard.rpc";
import type { TenantInfo } from "../types";

export function useTenantCard() {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  async function handleSaveName() {
    if (!tenant) return;
    const next = nameDraft.trim();
    if (!next) return;
    setSavingName(true);
    const { error } = await renameTenant(tenant.id, next);
    setSavingName(false);
    if (!error) {
      setTenant({ ...tenant, display_name: next });
      setEditingName(false);
    }
  }

  async function handleRegenerate() {
    if (!tenant) return;
    setRegenerating(true);
    const { data, error } = await regenerateJoinCode(tenant.id);
    setRegenerating(false);
    if (!error && data) setTenant({ ...tenant, join_code: data as string });
  }

  useEffect(() => {
    (async () => {
      const { data: auth } = await getAuthUser();
      if (!auth.user) return;
      const { data: profile } = await loadProfileTenantId(auth.user.id);
      if (!profile?.tenant_id) return;
      const { data: t } = await loadTenant(profile.tenant_id);
      if (t) setTenant(t as TenantInfo);
    })();
  }, []);

  return {
    tenant,
    regenerating,
    editingName,
    setEditingName,
    nameDraft,
    setNameDraft,
    savingName,
    handleSaveName,
    handleRegenerate,
  };
}
