import { useCallback, useState } from "react";
import type { UnclaimedStudent } from "../types";
import * as repo from "../dao/invoices.repo";
import { settlementPayload } from "./settlementPayload";
import { formatBillingMonth } from "./invoiceRows";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

export function useUnclaimed(tenantId: string | null) {
  const [unclaimed, setUnclaimed] = useState<UnclaimedStudent[]>([]);
  const [settling, setSettling] = useState<string | null>(null);
  const [settleAmount, setSettleAmount] = useState<Record<string, string>>({});
  const [settleError, setSettleError] = useState<string | null>(null);

  const replaceList = useCallback((rows: UnclaimedStudent[]) => {
    setSettleAmount({});
    setSettleError(null);
    setUnclaimed(rows);
  }, []);

  async function handleSettle(
    u: UnclaimedStudent,
    kind: "paid_outside" | "written_off",
    amount: number | null,
    genMonth: string,
    setGenResult: (s: string | null) => void
  ) {
    setSettling(u.student_id);
    const {
      data: { user },
    } = await repo.getUser();

    if (!user || !tenantId) {
      setSettling(null);
      setSettleError(NO_TENANT_MESSAGE);
      return;
    }

    const { error } = await repo.insertSettlement(
      settlementPayload({
        tenantId,
        studentId: u.student_id,
        lessons: u.lessons,
        earliest: u.earliest_session_date,
        settledThrough: u.latest_session_date,
        kind,
        amount,
        recordedBy: user.id,
      })
    );

    setSettling(null);
    if (error) {
      setSettleError(error.code === "ST001"
        ? "These lessons changed. Close this list and generate again to see what still needs payment."
        : error.message);
      return;
    }
    setSettleError(null);
    setUnclaimed((prev) => prev.filter((x) => x.student_id !== u.student_id));
    setGenResult(
      `Recorded for ${u.student_name ?? "that student"}. Generate again to close ` +
        `${formatBillingMonth(genMonth)}.`
    );
  }

  return {
    unclaimed,
    setUnclaimed: replaceList,
    settling,
    settleAmount,
    setSettleAmount,
    settleError,
    handleSettle,
    close: () => replaceList([]),
  };
}
