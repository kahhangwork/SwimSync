import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { loadTenant, renameTenant } from "../dao/business.repo";
import { regenerateJoinCode } from "../dao/business.rpc";
import type { TenantInfo } from "../types";

export function useBusiness() {
  const { tenantId, perms } = usePermissions();
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    void (async () => {
      const { data, error: failed } = await loadTenant(tenantId);
      if (stale) return;
      if (failed || !data) setError("Could not load your business. Reload to try again.");
      else setTenant(data);
    })();
    return () => {
      stale = true;
    };
  }, [tenantId]);

  async function handleSaveName() {
    const next = nameDraft.trim();
    if (!tenant || !next) return;
    setSavingName(true);
    setError(null);
    const { error: failed } = await renameTenant(tenant.id, next);
    setSavingName(false);
    if (failed) return setError(`Could not save the name: ${failed.message}`);
    setTenant((t) => t && { ...t, display_name: next });
    setEditingName(false);
  }

  async function handleRegenerate() {
    if (!tenant) return;
    setRegenerating(true);
    setError(null);
    const { data, error: failed } = await regenerateJoinCode(tenant.id);
    setRegenerating(false);
    if (failed || !data) return setError(`Could not make a new code: ${failed?.message ?? "no code came back"}`);
    setTenant((t) => t && { ...t, join_code: data });
  }

  return {
    tenant,
    error,
    regenerating,
    editingName,
    setEditingName,
    nameDraft,
    setNameDraft,
    savingName,
    handleSaveName,
    handleRegenerate,
    canEdit: can(perms, "profile", "edit"),
  };
}
