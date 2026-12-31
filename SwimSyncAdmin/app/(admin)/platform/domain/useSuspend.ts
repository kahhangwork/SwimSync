import { useState } from "react";
import type { StaffLoginBatch } from "@/lib/staffLogins";
import { postAs } from "../dao/platform.api";
import type { LoginTarget } from "./useStaffLogins";

type Target = { tenantId: string; tenantName: string; suspended: boolean };

export function useSuspend(
  setMessage: (m: string | null) => void,
  load: () => Promise<void>,
  finishLogins: (to: LoginTarget, first: StaffLoginBatch) => Promise<void>
) {
const [suspendModal, showSuspendModal] = useState<Target | null>(null);
const [suspendBusy, setSuspendBusy] = useState(false);
const [suspendError, setSuspendError] = useState<string | null>(null);

function setSuspendModal(target: Target | null) {
  setSuspendError(null);
  showSuspendModal(target);
}

async function toggleSuspend() {
  if (!suspendModal) return;
  setSuspendBusy(true);
  setSuspendError(null);
  setMessage(null);
  const { tenantId, tenantName, suspended } = suspendModal;
  const path = suspended ? "/api/unsuspend-tenant" : "/api/suspend-tenant";
  let json: StaffLoginBatch;
  try {
    const answer = await postAs<StaffLoginBatch>(path, { tenantId, batched: true });
    if (!answer.res.ok) throw new Error(answer.json.error);
    json = answer.json;
  } catch (cause) {
    setSuspendBusy(false);
    setSuspendError((cause instanceof Error && cause.message) || "Something went wrong — press again.");
    await load();
    return;
  }
  setSuspendBusy(false);
  setSuspendModal(null);
  if (json.suspended === suspended) {
    setMessage(`Someone changed ${tenantName} at the same time. Check its status below.`);
    await load();
    return;
  }
  await Promise.all([finishLogins({ tenantId, tenantName }, json), load()]);
}

  return { suspendModal, setSuspendModal, suspendBusy, suspendError, toggleSuspend };
}
