import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/wages.repo";
import type { CoachRow } from "../types";
import { toCoachRow, unknownWriteOutcome } from "./wageRows";

export function useWages() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [rainPays, setRainPays] = useState(false);
  const [runDay, setRunDay] = useState(15);
  const [confirmed, setConfirmed] = useState<{ rain_pays_coach: boolean; wage_run_day: number } | null>(null);
  const [coaches, setCoaches] = useState<CoachRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const retry = useGuardedLoad(async isStale => {
    setFailed(false);
    setMessage(null);
    setLoading(true);
    try {
      const { data: auth, error } = await repo.getAuthUser();
      if (error || !auth.user) throw new Error();
      const { data: profile, error: profileError } = await repo.loadProfileTenant(auth.user.id);
      if (profileError || !profile) throw new Error();
      if (!profile.tenant_id) {
        if (!isStale()) setTenantId(null);
        return;
      }
      const tid = profile.tenant_id;
      const [policy, roster] = await Promise.all([repo.loadTenantPolicy(tid), repo.loadCoaches(tid)]);
      if (!policy.data || policy.error || !roster.data || roster.error) throw new Error();
      if (isStale()) return;
      setConfirmed(policy.data);
      setRainPays(policy.data.rain_pays_coach ?? false);
      setRunDay(policy.data.wage_run_day ?? 15);
      setCoaches(roster.data.map(toCoachRow));
      setTenantId(tid);
    } catch {
      if (isStale()) return;
      setTenantId(null);
      setCoaches([]);
      setFailed(true);
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => {
    void retry();
  }, [retry]);

  async function loadCoaches(tid: string) {
    if (!tenantId || tid !== tenantId) return;
    setMessage("Rate saved.");
    setBusy(true);
    try {
      const { data, error } = await repo.loadCoaches(tid);
      if (error || !data) throw new Error();
      setCoaches(data.map(toCoachRow));
    } catch {
      setFailed(true);
      setCoaches([]);
      setTenantId(null);
    } finally {
      setBusy(false);
    }
  }

  async function updateTenant(patch: Record<string, unknown>) {
    if (!tenantId || !confirmed || busy) return;
    if (patch.wage_run_day === confirmed.wage_run_day) {
      setRunDay(confirmed.wage_run_day);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { data, error, status } = await repo.updateTenant(tenantId, patch);
      if (unknownWriteOutcome(status)) throw new Error();
      if (error) {
        setRainPays(confirmed.rain_pays_coach);
        setRunDay(confirmed.wage_run_day);
        setMessage(`Could not change pay policy: ${error.message}`);
        return;
      }
      if (!data) throw new Error();
      setConfirmed(data);
      setRainPays(data.rain_pays_coach);
      setRunDay(data.wage_run_day);
    } catch {
      setTenantId(null);
      setFailed(true);
      setCoaches([]);
      setMessage("Could not confirm the pay policy. Retry to check the saved settings.");
    } finally {
      setBusy(false);
    }
  }

  return {
    tenantId,
    rainPays, setRainPays,
    runDay, setRunDay,
    coaches, loadCoaches, loading, failed, retry,
    updateTenant,
    busy, setBusy,
    message, setMessage,
  };
}
