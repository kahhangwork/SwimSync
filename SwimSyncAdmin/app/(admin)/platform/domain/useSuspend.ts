
import { useState } from "react";
import { postAs } from "../dao/platform.api";
import type { SuspendTenantResponse } from "@/app/api/suspend-tenant/route";
import type { UnsuspendTenantResponse } from "@/app/api/unsuspend-tenant/route";

export function useSuspend(
  setMessage: (m: string | null) => void,
  load: () => Promise<void>
) {
const [suspendModal, setSuspendModal] = useState<{
  tenantId: string;
  tenantName: string;
  suspended: boolean;
} | null>(null);
const [suspendBusy, setSuspendBusy] = useState(false);
const [suspendError, setSuspendError] = useState<string | null>(null);

async function toggleSuspend() {
  if (!suspendModal) return;
  setSuspendBusy(true);
  setSuspendError(null);
  const path = suspendModal.suspended
    ? "/api/unsuspend-tenant"
    : "/api/suspend-tenant";
  const { res, json } = await postAs<SuspendTenantResponse | UnsuspendTenantResponse>(path, {
    tenantId: suspendModal.tenantId,
  });
  setSuspendBusy(false);
  if (!res.ok) {
    setSuspendError(json.error ?? "Something went wrong — press again.");
    return;
  }
  setMessage(
    suspendModal.suspended
      ? `${suspendModal.tenantName} is operating again — staff logins restored (individually disabled staff stay disabled).`
      : `${suspendModal.tenantName} is suspended — its app is dark and staff logins are blocked.`
  );
  setSuspendModal(null);
  await load();
}

  return { suspendModal, setSuspendModal, suspendBusy, suspendError, toggleSuspend };
}
