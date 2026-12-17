import { useEffect, useState } from "react";
import { resolveShadows } from "@/lib/lessonAttribution";
import { useTableSort } from "@/components/Table";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/wages.repo";
import type { LessonSessionSelectRow } from "../dao/wages.repo";
import * as rpc from "../dao/wages.rpc";
import type { CoachRow, PayoutRow } from "../types";
import {
  buildLessonLines,
  summarisePayout,
  grossMatchesItems,
  type PayoutItem,
  type SessionRosterRow,
} from "./payoutItems";
import { currentMonth, toPayoutItems } from "./wageRows";

export function usePayroll(
  tenantId: string | null,
  coaches: CoachRow[],
  setBusy: (b: boolean) => void,
  setMessage: (m: string | null) => void
) {
  const [period, setPeriod] = useState(currentMonth());
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  async function fillPayouts(tenantId: string, isStale: () => boolean) {
    const { data, error } = await repo.loadPayouts(tenantId, period);

    if (isStale()) return;

    if (error) {
      setLoadError(error.message);
      setPayouts([]);
      return;
    }

    const itemsByPayout = new Map<string, PayoutItem[]>(
      (data ?? []).map((p) => [p.id, toPayoutItems(p)])
    );

    const sessionIds = new Set(
      [...itemsByPayout.values()].flat().map((i) => i.lesson_session_id)
    );

    let rosterRows: SessionRosterRow[] = [];
    let rosterError: string | null = null;
    if (sessionIds.size > 0) {
      const { data: roster, error: rosterErr } = await repo.loadSessionCoaches(tenantId);

      if (isStale()) return;

      if (rosterErr) rosterError = `Could not label covers: ${rosterErr.message}`;
      else
        rosterRows = ((roster ?? []) as SessionRosterRow[]).filter((r) =>
          sessionIds.has(r.lesson_session_id)
        );
    }

    let shadowedByCoach = new Map<string, Set<string>>();
    if (sessionIds.size > 0) {
      const [
        { data: assigns, error: assignErr },
        { data: absences, error: absErr },
      ] = await Promise.all([
        repo.loadClassShadowCoaches(tenantId),
        repo.loadSessionCoachAbsences(tenantId),
      ]);

      if (isStale()) return;

      const shadowClassIds = [
        ...new Set((assigns ?? []).map((a) => a.class_id as string)),
      ];
      const { data: lessonRows, error: lessonErr } =
        shadowClassIds.length > 0
          ? await repo.loadLessonSessionsForClasses(shadowClassIds)
          : { data: [] as LessonSessionSelectRow[], error: null };

      if (isStale()) return;

      const shadowErr = assignErr ?? absErr ?? lessonErr;
      if (shadowErr) {
        rosterError = [rosterError, `Could not label shadow lessons: ${shadowErr.message}`]
          .filter(Boolean)
          .join(" · ");
      }

      shadowedByCoach = resolveShadows({
        lessons: (lessonRows ?? []).map((ls) => ({
          lesson_session_id: ls.id,
          class_id: ls.class_id,
          session_date: ls.session_date,
        })),
        shadows: assigns ?? [],
        absences: absences ?? [],
      }).shadowedByCoach;
    }

    setLoadError(rosterError);

    setPayouts(
      (data ?? []).map((p) => {
        const lines = buildLessonLines(
          itemsByPayout.get(p.id) ?? [],
          rosterRows,
          p.coach_id,
          shadowedByCoach.get(p.coach_id) ?? new Set<string>()
        );
        const summary = summarisePayout(lines);
        const gross_amount = Number(p.gross_amount);
        return {
          id: p.id,
          coach_id: p.coach_id,
          coach_name: coaches.find((c) => c.id === p.coach_id)?.name ?? "—",
          gross_amount,
          status: p.status,
          lines,
          summary,
          grossOk: grossMatchesItems(gross_amount, summary),
        };
      })
    );
  }

  const loadPayouts = useGuardedLoad(async (isStale) => {
    try {
      if (tenantId && coaches.length) await fillPayouts(tenantId, isStale);
    } finally {
      if (!isStale()) setLoadingPayouts(false);
    }
  });

  useEffect(() => {
    if (tenantId && coaches.length) {
      setExpanded(null);
      setLoadingPayouts(true);
    }
    void loadPayouts();
  }, [tenantId, period, coaches.length]);

  async function handleRun() {
    if (!tenantId) return;
    setBusy(true);
    setMessage(null);
    const { error } = await rpc.generateCoachPayouts({
      p_tenant_id: tenantId,
      p_period_month: period,
    });
    if (error) {
      setBusy(false);
      setMessage(`Could not run payroll: ${error.message}`);
      return;
    }
    await loadPayouts();
    setBusy(false);
    setMessage("Payroll calculated. Draft payouts recalculate every run.");
  }

  async function handleMarkPaid(id: string) {
    setBusy(true);
    const { error } = await rpc.markPayoutPaid({ p_payout_id: id });
    if (error) {
      setBusy(false);
      setMessage(`Could not mark paid: ${error.message}`);
      return;
    }
    await loadPayouts();
    setBusy(false);
    setMessage(
      "Marked paid and frozen. A later correction to this month becomes an adjustment on the next one."
    );
  }

  const payoutSort = useTableSort<PayoutRow>({
    key: "coach_name",
    accessors: {
      status: (p) => (p.status === "paid" ? "Paid" : "Draft"),
      lessons: (p) => p.summary.lessons,
    },
  });
  const visiblePayouts = payoutSort.apply(payouts);

  return {
    period, setPeriod,
    payouts,
    loadError,
    loadingPayouts,
    expanded, setExpanded,
    handleRun,
    handleMarkPaid,
    payoutSort, visiblePayouts,
  };
}
