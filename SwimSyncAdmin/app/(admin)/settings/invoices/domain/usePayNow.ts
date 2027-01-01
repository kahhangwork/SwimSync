import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { SETTINGS_SAVED } from "@/components/settings/useSettingsForm";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import { loadNumbers, loadWaiting, removeNumber } from "../dao/payNow.repo";
import { confirmNumber, discardNumber, saveNumber } from "../dao/payNow.rpc";
import type { PayNowKind, PayNowNumbers } from "../types";

type Answer = { error: { message: string; code?: string } | null; status: number };

const DROPPED = "The connection dropped, so this may not have saved. Check what is shown, then try again.";

function problemIn({ error, status }: Answer): string | null {
  if (status === 0 || status === 408 || status >= 500) return DROPPED;
  if (error?.code === "PGRST116") return "Your PayNow numbers changed on another screen, so nothing was removed. Check them, then try again.";
  return error?.message ?? null;
}

async function read(tenantId: string): Promise<PayNowNumbers | null> {
  const [{ data: school }, { data: waiting }] = await Promise.all([loadNumbers(tenantId), loadWaiting(tenantId)]);
  if (!school || !waiting) return null;
  const waitingFor = (kind: PayNowKind) => waiting.find((w) => w.kind === kind)?.value ?? null;
  return {
    school: school.display_name,
    picture: Boolean(school.paynow_qr_url?.trim()),
    inUse: { uen: school.paynow_uen, mobile: school.paynow_mobile },
    waiting: { uen: waitingFor("uen"), mobile: waitingFor("mobile") },
  };
}

export function usePayNow() {
  const { tenantId, perms } = usePermissions();
  const [numbers, setNumbers] = useState<PayNowNumbers | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ kind: PayNowKind; text: string } | null>(null);
  const running = useRef(false);

  const load = useGuardedLoad(async (isStale) => {
    if (!tenantId) return;
    const next = await read(tenantId).catch(() => null);
    if (isStale()) return;
    setNumbers(next);
    setFailed(!next);
  });

  useEffect(() => {
    void load();
  }, [load, tenantId]);

  async function run(kind: PayNowKind, action: (tenant: string) => PromiseLike<Answer>): Promise<boolean> {
    if (!tenantId || running.current) return false;
    running.current = true;
    setBusy(true);
    setProblem(null);
    const text = await Promise.resolve(action(tenantId)).then(problemIn, () => DROPPED);
    await load();
    window.dispatchEvent(new Event(SETTINGS_SAVED));
    setProblem(text ? { kind, text } : null);
    setBusy(false);
    running.current = false;
    return !text;
  }

  return {
    numbers,
    failed,
    busy,
    problem,
    canEdit: can(perms, "billing", "edit"),
    retry: () => load(),
    clearProblem: () => setProblem(null),
    save: (kind: PayNowKind, typed: string) => run(kind, (tenant) => saveNumber(tenant, kind, typed)),
    confirm: (kind: PayNowKind, tested: string) => run(kind, (tenant) => confirmNumber(tenant, kind, tested)),
    discard: (kind: PayNowKind, shown: string) => run(kind, (tenant) => discardNumber(tenant, kind, shown)),
    remove: (kind: PayNowKind, seen: PayNowNumbers["inUse"]) => run(kind, (tenant) => removeNumber(tenant, kind, seen)),
  };
}

export type PayNowModel = ReturnType<typeof usePayNow>;
