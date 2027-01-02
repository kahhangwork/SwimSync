import { useState, useCallback, useRef } from "react";
import {
  parsePayoutItems,
  breakdownByPayout,
  type PayoutBreakdown,
  type PayoutItem,
} from "@/lib/payoutBreakdown";
import { formatSgd } from "@/lib/money";
import { useAppStore } from "@/store/useAppStore";
import { ITEM_LIMIT } from "../constants";
import { fetchMyPayouts, fetchPayoutItems } from "../dao/coachPay.repo";
import type { MyPayout } from "../types";
import type { PayoutItemRow } from "../dao/coachPay.repo";

function ratesOf(items: PayoutItem[]): Map<string, number> {
  const amounts = new Map<string, Set<number>>();
  for (const item of items) {
    if (!item.isAdjustment) amounts.set(item.payoutId, (amounts.get(item.payoutId) ?? new Set<number>()).add(item.amount));
  }
  return new Map([...amounts].filter(([, set]) => set.size === 1).map(([id, set]) => [id, [...set][0]]));
}

export function useMyPay() {
  const profileId = useAppStore((s) => s.session?.id);
  const [myPayouts, setMyPayouts] = useState<MyPayout[]>([]);
  const [breakdowns, setBreakdowns] = useState<Map<string, PayoutBreakdown>>(
    new Map()
  );
  const [rates, setRates] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [linesFailed, setLinesFailed] = useState(false);
  const turn = useRef(0);

  const loadData = useCallback(async () => {
    if (!profileId) return;
    const mine = ++turn.current;
    setLoading(true);

    const { data: payoutRows, error } = await fetchMyPayouts(profileId);
    if (mine !== turn.current) return;
    const payouts = (payoutRows ?? []).map((p) => ({
      id: p.id,
      period_month: p.period_month,
      gross_amount: Number(p.gross_amount),
      status: p.status,
    }));
    const { data: itemRows, error: itemError } =
      payouts.length > 0
        ? await fetchPayoutItems(payouts.map((p) => p.id))
        : { data: [] as PayoutItemRow[], error: null };
    if (mine !== turn.current) return;
    const rows = itemRows ?? [];
    setFailed(Boolean(error));
    setMyPayouts(payouts);
    setLinesFailed(Boolean(itemError) || rows.length >= ITEM_LIMIT);
    const items = rows.length >= ITEM_LIMIT ? [] : parsePayoutItems(rows);
    setBreakdowns(breakdownByPayout(items));
    setRates(ratesOf(items));

    setLoading(false);
  }, [profileId]);

  const totalPaid = myPayouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.gross_amount, 0);
  const totalPaidLabel = formatSgd(totalPaid);

  return {
    myPayouts,
    breakdowns,
    rates,
    loading,
    failed,
    linesFailed,
    loadData,
    totalPaid,
    totalPaidLabel,
  };
}
