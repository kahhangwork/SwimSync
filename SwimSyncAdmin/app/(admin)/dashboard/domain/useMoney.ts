import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { loadUnpaidFor } from "../dao/dashboard.repo";
import { lastMonthCollected } from "../dao/dashboard.rpc";
import type { MoneyState } from "../types";
import { lastMonthMoney, stillToCome } from "./lastMonthMoney";
import type { DashboardAccess } from "./useDashboardAccess";

async function readMoney(): Promise<MoneyState> {
  const reply = await lastMonthCollected();
  const month = reply.data?.[0]?.billing_month;
  const toCome = month ? await loadUnpaidFor(month).then(stillToCome, () => null) : null;
  return lastMonthMoney(reply, todayInSg(), toCome);
}

export function useMoney({ tenantId, allowed }: DashboardAccess, tick: number): MoneyState {
  const [state, setState] = useState<MoneyState>({ status: "none" });
  const billing = allowed("billing");

  useEffect(() => {
    if (!tenantId || !billing) return;
    let stale = false;
    const show = (next: MoneyState) => {
      if (!stale) setState(next);
    };
    readMoney().then(show, () => show({ status: "failed" }));
    return () => {
      stale = true;
    };
  }, [tenantId, billing, tick]);

  return state;
}
