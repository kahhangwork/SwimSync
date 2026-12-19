import { useState } from "react";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import * as repo from "../dao/students.repo";
import * as rpc from "../dao/students.rpc";
import type { StudentRow } from "../types";

export function usePackageSettings() {
  const [threshold, setThreshold] = useState("2");
  const [expiryDays, setExpiryDays] = useState("14");
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(new Map());

  const [packageLoading, setPackageLoading] = useState(true);
  const [packageError, setPackageError] = useState(false);
  async function loadPackages(allowed = true) {
    setPackageLoading(allowed);
    setPackageError(false);
    try {
      const { data: userRes } = await repo.getCurrentUser();
      const userId = userRes.user?.id;
      const prof = userId ? (await repo.fetchTenantPackageSettings(userId)).data : null;
      setTenantId(prof?.tenant_id ?? null);
      const stored = prof?.tenants?.low_package_lessons;
      if (stored !== null && stored !== undefined) setThreshold(String(stored));
      const storedDays = prof?.tenants?.package_expiry_warning_days;
      if (storedDays !== null && storedDays !== undefined) setExpiryDays(String(storedDays));

      if (!allowed) return;
      const { data: cov, error } = await rpc.fetchPackageCoverage();
      setPackageError(!!error || !cov);
      setCovMap(coverageByStudent(cov ?? []));
    } catch {
      setPackageError(true);
      setCovMap(new Map());
    } finally {
      setPackageLoading(false);
    }
  }

  const runningLow = (s: StudentRow) => covMap.get(s.id)?.low === true;

  return {
    packageLoading,
    packageError,
    threshold,
    expiryDays,
    tenantId,
    covMap,
    loadPackages,
    runningLow,
  };
}

export type PackageSettingsState = ReturnType<typeof usePackageSettings>;
