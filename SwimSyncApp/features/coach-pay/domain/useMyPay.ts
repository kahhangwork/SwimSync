import { useState, useCallback } from "react";
import {
  parsePayoutItems,
  breakdownByPayout,
  type PayoutBreakdown,
} from "@/lib/payoutBreakdown";
import { formatSgd } from "@/lib/money";
import { ITEM_LIMIT } from "../constants";
import { fetchMyPayouts, fetchPayoutItems } from "../dao/coachPay.repo";
import type { MyPayout } from "../types";
import type { PayoutItemRow } from "../dao/coachPay.repo";

export function useMyPay() {
  const [myPayouts, setMyPayouts] = useState<MyPayout[]>([]);
  const [breakdowns, setBreakdowns] = useState<Map<string, PayoutBreakdown>>(
    new Map()
  );
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);

    const { data: payoutRows } = await fetchMyPayouts();

    const payouts = (payoutRows ?? []).map((p) => ({
      id: p.id,
      period_month: p.period_month,
      gross_amount: Number(p.gross_amount),
      status: p.status,
    }));
    setMyPayouts(payouts);

    const { data: itemRows } =
      payouts.length > 0
        ? await fetchPayoutItems(payouts.map((p) => p.id))
        : { data: [] as PayoutItemRow[] };
    const rows = itemRows ?? [];
    setBreakdowns(
      rows.length >= ITEM_LIMIT ? new Map() : breakdownByPayout(parsePayoutItems(rows))
    );

    setLoading(false);
  }, []);

  const totalPaid = myPayouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.gross_amount, 0);
  const totalPaidLabel = formatSgd(totalPaid);

  return {
    myPayouts,
    breakdowns,
    loading,
    loadData,
    totalPaid,
    totalPaidLabel,
  };
}
