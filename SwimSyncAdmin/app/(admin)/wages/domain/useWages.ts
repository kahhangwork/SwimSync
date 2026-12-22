import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/wages.repo";
import type { CoachRow } from "../types";
import { toCoachRow } from "./wageRows";

export function useWages() {
  const [tenantId, setTenantId] = useState<string | null>(null);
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
      const roster = await repo.loadCoaches(tid);
      if (!roster.data || roster.error) throw new Error();
      if (isStale()) return;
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

  return {
    tenantId,
    coaches, loading, failed, retry,
    busy, setBusy,
    message, setMessage,
  };
}
