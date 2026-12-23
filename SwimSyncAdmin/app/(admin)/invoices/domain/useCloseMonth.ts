import { useEffect, useState } from "react";
import type { BillingMonthRow } from "@/lib/billingMonths";
import { todayInSg } from "@/lib/lessonDates";
import { dueNote, generateDisabled, monthStatus } from "./closeMonth";
import { useBillingTerms } from "./useBillingTerms";
import { useMonthMarking } from "./useMonthMarking";

type Input = {
  rows: BillingMonthRow[];
  rowsLoaded: boolean;
  rowsFailed: boolean;
  genMonth: string;
  setGenMonth: (month: string) => void;
  latestBillableMonth: string;
  generating: boolean;
  dialogOpen: boolean;
  tenantId: string | null;
};

export function useCloseMonth({ rows, rowsLoaded, rowsFailed, genMonth, setGenMonth, latestBillableMonth, generating, dialogOpen, tenantId }: Input) {
  const [picked, setPicked] = useState(false);
  const busy = generating || dialogOpen;
  const terms = useBillingTerms(tenantId);
  const today = todayInSg();
  const [, setDay] = useState(today);
  useEffect(() => {
    const clock = setInterval(() => setDay(todayInSg()), 30_000);
    return () => clearInterval(clock);
  }, []);
  const lastClosed = rows.some((r) => r.month === latestBillableMonth && r.state === "closed");
  const nextUp = lastClosed ? today.slice(0, 7) : latestBillableMonth;
  const month = busy || picked || genMonth !== latestBillableMonth ? genMonth : nextUp;
  const ended = month <= latestBillableMonth;
  const row = rows.find((r) => r.month === month) ?? null;

  useEffect(() => {
    if (!picked && !busy) setGenMonth(latestBillableMonth);
  }, [latestBillableMonth, busy]);

  return {
    month,
    ended,
    status: monthStatus({ month, ended, completedAt: row?.period?.completed_at ?? null, rowsLoaded, rowsFailed }),
    row,
    marking: useMonthMarking(month, busy),
    disabled: generateDisabled(month, latestBillableMonth, generating),
    due: dueNote({ month, ended, today, terms }),
    locked: busy,
    backTo: month === nextUp ? null : nextUp,
    pick(next: string) {
      if (!next || busy) return;
      setPicked(true);
      setGenMonth(next);
    },
    back() {
      if (busy) return;
      setPicked(false);
      setGenMonth(latestBillableMonth);
    },
  };
}
