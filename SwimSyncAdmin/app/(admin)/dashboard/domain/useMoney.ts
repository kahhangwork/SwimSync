import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { lastMonthCollected } from "../dao/dashboard.rpc";
import type { MoneyState } from "../types";
import { lastMonthMoney } from "./lastMonthMoney";
import type { DashboardAccess } from "./useDashboardAccess";

export function useMoney({ tenantId, allowed }: DashboardAccess, tick: number): MoneyState {
  const [state, setState] = useState<MoneyState>({ status: "none" });
  const billing = allowed("billing");

  useEffect(() => {
    if (!tenantId || !billing) return;
    let stale = false;
    lastMonthCollected().then(
      (reply) => {
        if (!stale) setState(lastMonthMoney(reply, todayInSg()));
      },
      () => {
        if (!stale) setState({ status: "failed" });
      }
    );
    return () => {
      stale = true;
    };
  }, [tenantId, billing, tick]);

  return state;
}
