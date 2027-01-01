import { useEffect, useState } from "react";
import { fetchLiveBalance, fetchPackageUsage, type UsageRow } from "../dao/family.rpc";

export function usePackageUsage(packageId: string) {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setFailed(false);
    Promise.all([fetchPackageUsage(packageId), fetchLiveBalance(packageId)]).then(
      ([usage, balance]) => {
        if (!alive) return;
        const now = balance.data?.[0]?.live_lessons_remaining;
        const bad = Boolean(usage.error || balance.error) || now === undefined || now === null;
        setFailed(bad);
        setRows(bad ? null : (usage.data ?? []));
        setLeft(bad ? null : Number(now));
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [packageId]);

  return { rows, left, failed };
}
