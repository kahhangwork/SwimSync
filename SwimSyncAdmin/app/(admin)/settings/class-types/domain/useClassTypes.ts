import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { distinctNames } from "@/lib/packageNames";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import { can } from "@/lib/permissions";
import * as repo from "../dao/classTypes.repo";
import type { ClassType, PackageOption } from "../types";

export function useClassTypes() {
  const { userId, tenantId, perms } = usePermissions();
  const seesPrices = can(perms, "packages", "view");
  const [types, setTypes] = useState<ClassType[] | null>(null);
  const [packages, setPackages] = useState<PackageOption[] | null>(null);
  const [charging, setCharging] = useState<boolean | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<ClassType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useGuardedLoad(async (isStale) => {
    if (!tenantId) return;
    const [list, offers, terms] = await Promise.all([
      repo.loadClassTypes(tenantId),
      repo.loadPackages(tenantId, seesPrices),
      Promise.resolve(readChargeTerms(tenantId)).catch(() => null),
    ]);
    if (isStale()) return;
    setTypes(list.data);
    setPackages(offers.data && distinctNames(offers.data));
    setCharging(terms && !terms.error ? terms.data?.enabled === true : null);
    setStatus(list.data ? "ready" : "failed");
  });

  useEffect(() => {
    void load();
  }, [load, tenantId, seesPrices]);

  function close() {
    setAdding(false);
    setRemoving(null);
    setName("");
    setError(null);
  }

  async function write(send: (tenantId: string) => PromiseLike<{ error: { code: string } | null }>, refusal: (code: string) => string) {
    if (!tenantId) return setError(NO_TENANT_MESSAGE);
    setBusy(true);
    setError(null);
    try {
      const { error: refused } = await send(tenantId);
      if (refused) return setError(refusal(refused.code));
      await load();
      close();
    } catch {
      setError(refusal(""));
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    await write(
      (tenant_id) => repo.insertClassType({ name: trimmed, tenant_id }),
      (code) => (code === "23505" ? `You already have a class type called "${trimmed}".` : "Could not add that class type."),
    );
  }

  async function remove(type: ClassType) {
    if (busy) return;
    await write(
      (tenant) => repo.deleteClassType(tenant, type.id),
      (code) => (code === "23503"
        ? `"${type.name}" is still used by a class, package, trial price or booking, so it can't be removed.`
        : "Could not remove that class type."),
    );
  }

  return {
    types, packages, charging, status, userId,
    canEdit: can(perms, "operations", "edit"),
    adding, name, setName, removing, busy, error,
    openAdd: () => setAdding(true),
    askRemove: setRemoving,
    add, remove, close,
    retry: () => load(),
  };
}

export type ClassTypesState = ReturnType<typeof useClassTypes>;
