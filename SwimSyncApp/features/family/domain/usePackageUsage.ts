import { useEffect, useState } from "react";
import { fetchPackageUsage, type UsageRow } from "../dao/family.rpc";

export function usePackageUsage(packageId: string) {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setFailed(false);
    fetchPackageUsage(packageId).then(
      ({ data, error }) => {
        if (!alive) return;
        setFailed(Boolean(error));
        setRows(error ? null : (data ?? []));
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [packageId]);

  return { rows, failed };
}
