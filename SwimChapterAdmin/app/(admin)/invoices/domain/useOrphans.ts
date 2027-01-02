import { useState } from "react";
import type { OrphanLine } from "../types";
import * as repo from "../dao/invoices.repo";
import * as rpc from "../dao/invoices.rpc";
import { settlementPayload } from "./settlementPayload";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { useGuardedLoad } from "@/components/useGuardedLoad";

export function useOrphans(tenantId: string | null) {
  const [orphans, setOrphans] = useState<OrphanLine[]>([]);
  const [orphansRead, setOrphansRead] = useState(false);
  const [orphansLoading, setOrphansLoading] = useState(false);
  const [orphansLoadError, setOrphansLoadError] = useState<string | null>(null);
  const [orphanSettling, setOrphanSettling] = useState<string | null>(null);
  const [orphanAmount, setOrphanAmount] = useState<Record<string, string>>({});
  const [orphanError, setOrphanError] = useState<string | null>(null);

  const loadOrphans = useGuardedLoad(async (isStale, tid: string) => {
    setOrphansLoading(true);
    const { data, error } = await rpc.unbilledSealedLessons(tid);
    if (isStale()) return;
    setOrphansLoading(false);
    if (error || !data) {
      setOrphansLoadError(error?.message || "the list did not arrive");
      return;
    }
    setOrphansLoadError(null);
    setOrphans(data as OrphanLine[]);
    setOrphanAmount({});
    setOrphansRead(true);
  });

  async function handleSettleOrphan(
    line: OrphanLine,
    kind: "paid_outside" | "written_off",
    amount: number | null
  ) {
    if (!tenantId) return;
    setOrphanSettling(`${line.student_id}:${line.billing_month}`);
    const {
      data: { user },
    } = await repo.getUser();

    if (!user) {
      setOrphanSettling(null);
      setOrphanError(NO_TENANT_MESSAGE);
      return;
    }

    const { data: now, error: unread } = await rpc.unbilledSealedLessons(tenantId);
    const latest = ((now ?? []) as OrphanLine[]).find((l) => l.student_id === line.student_id && l.billing_month === line.billing_month);
    if (unread || latest?.lessons !== line.lessons || latest.earliest_session_date !== line.earliest_session_date || latest.latest_session_date !== line.latest_session_date) {
      setOrphanSettling(null);
      if (!unread) await loadOrphans(tenantId);
      setOrphanError(unread ? unread.message : "These lessons have just changed. Check the list, then try again.");
      return;
    }

    const { error } = await repo.insertSettlement(
      settlementPayload({
        tenantId,
        studentId: line.student_id,
        lessons: line.lessons,
        earliest: line.earliest_session_date,
        settledThrough: line.latest_session_date,
        kind,
        amount,
        recordedBy: user.id,
      })
    );

    setOrphanSettling(null);
    if (error) {
      setOrphanError(error.message);
      return;
    }
    setOrphanError(null);
    await loadOrphans(tenantId);
  }

  return {
    orphans,
    orphansRead,
    orphansLoading,
    orphansLoadError,
    orphanSettling,
    orphanAmount,
    setOrphanAmount,
    orphanError,
    loadOrphans,
    handleSettleOrphan,
  };
}
