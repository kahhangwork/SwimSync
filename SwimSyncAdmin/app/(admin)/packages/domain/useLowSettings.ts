"use client";


import { useEffect, useRef, useState } from "react";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { parseCount } from "./lowSettings";

type Write = (tenantId: string, n: number) => PromiseLike<{ error: unknown }>;
type Field = "threshold" | "expiryDays";

export function useLowSettings() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [threshold, setThreshold] = useState("");
  const [expiryDays, setExpiryDays] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loaded = tenantId !== null;
  const saved = useRef<Record<Field, number | null>>({ threshold: null, expiryDays: null });
  const queue = useRef<Record<Field, Promise<void>>>({
    threshold: Promise.resolve(),
    expiryDays: Promise.resolve(),
  });

  useEffect(() => {
    let stale = false;
    async function load() {
      try {
        const tenant = await rpc.myTenantId();
        if (stale) return;
        if (!tenant) throw new Error("Missing business");
        const { data, error } = await repo.loadLowSettings(tenant);
        if (stale) return;
        if (error || !data || !Number.isSafeInteger(data.low_package_lessons) || data.low_package_lessons < 0 ||
          !Number.isSafeInteger(data.package_expiry_warning_days) || data.package_expiry_warning_days < 0) {
          throw new Error("Incomplete settings");
        }
        setThreshold(String(data.low_package_lessons));
        setExpiryDays(String(data.package_expiry_warning_days));
        saved.current = { threshold: data.low_package_lessons, expiryDays: data.package_expiry_warning_days };
        setTenantId(tenant);
      } catch {
        if (!stale) setLoadError("Could not load renewal thresholds.");
      }
    }
    void load();
    return () => { stale = true; };
  }, [attempt]);

  function retry() {
    if (!loadError) return;
    setLoadError(null);
    setAttempt(value => value + 1);
  }

  function commit(field: Field, value: string, write: Write) {
    const n = parseCount(value);
    if (n === null || !tenantId || n === saved.current[field]) return;
    const previous = saved.current[field];
    saved.current[field] = n;
    queue.current[field] = queue.current[field].then(async () => {
      const error = await Promise.resolve(write(tenantId, n)).then(
        (r) => r.error,
        (e: unknown) => e ?? "failed"
      );
      if (error && saved.current[field] === n) saved.current[field] = previous;
      setSaveError(error ? "Couldn't save that setting — please try again." : null);
    });
  }

  return {
    threshold,
    expiryDays,
    saveError,
    loadError,
    retry,
    loaded,
    setThreshold,
    setExpiryDays,
    commitThreshold: () => commit("threshold", threshold, repo.updateLowPackageLessons),
    commitExpiryDays: () => commit("expiryDays", expiryDays, repo.updatePackageExpiryDays),
  };
}

export type LowSettingsState = ReturnType<typeof useLowSettings>;
