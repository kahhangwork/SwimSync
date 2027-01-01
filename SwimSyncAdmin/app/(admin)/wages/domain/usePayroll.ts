import { useEffect, useRef, useState } from "react";
import { resolveShadows } from "@/lib/lessonAttribution";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/wages.repo";
import * as rpc from "../dao/wages.rpc";
import type { CoachRow, PayoutRow } from "../types";
import {
  buildLessonLines,
  summarisePayout,
  grossMatchesItems,
  type PayoutItem,
  type SessionRosterRow,
} from "./payoutItems";
import { currentMonth, toPayoutItems, unknownWriteOutcome } from "./wageRows";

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

    if (error || !data) {
      setLoadError(error?.message ?? "Incomplete payout data.");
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
    let shadowedByCoach = new Map<string, Set<string>>();
    if (sessionIds.size > 0) {
      const ids = [...sessionIds];
      const [roster, absences, lessons] = await Promise.all([
        repo.loadSessionCoaches(tenantId, ids),
        repo.loadSessionCoachAbsences(tenantId, ids),
        repo.loadLessonSessions(ids),
      ]);
      if (isStale()) return;
      if (roster.error || !roster.data || absences.error || !absences.data || lessons.error || !lessons.data) {
        setLoadError("Could not load the lesson and cover details for these payouts.");
        return;
      }
      rosterRows = roster.data;
      const classIds = [...new Set(lessons.data.map(row => row.class_id))];
      const assignments = await repo.loadClassShadowCoaches(tenantId, classIds);
      if (isStale()) return;
      if (assignments.error || !assignments.data) {
        setLoadError("Could not load the shadow assignments for these payouts.");
        return;
      }
      shadowedByCoach = resolveShadows({
        lessons: lessons.data.map(ls => ({
          lesson_session_id: ls.id, class_id: ls.class_id, session_date: ls.session_date,
        })),
        shadows: assignments.data,
        absences: absences.data,
      }).shadowedByCoach;
      const lastDays = lessons.data.flatMap(lesson => assignments.data
        .filter(a => a.class_id === lesson.class_id && a.effective_to === lesson.session_date)
        .map(a => ({ lessonId: lesson.id, coachId: a.coach_id })));
      const paidAs = await Promise.all(lastDays.map(d => rpc.lessonPaidAs(d.lessonId, d.coachId)));
      if (isStale()) return;
      if (paidAs.some(answer => answer.error)) {
        setLoadError("Could not load the shadow assignments for these payouts.");
        return;
      }
      lastDays.forEach((d, n) => {
        if (paidAs[n].data === "terms") shadowedByCoach.get(d.coachId)?.delete(d.lessonId);
      });
    }

    const names = new Map(coaches.map(c => [c.id, c.name]));
    if (data.some(row => !names.has(row.coach_id))) {
      setLoadError("Missing coach for this payout.");
      setPayouts([]);
      return;
    }
    setLoadError(null);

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
          coach_name: names.get(p.coach_id) ?? "—",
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
    setExpanded(null);
    setPayouts([]);
    setLoadError(null);
    setLoadingPayouts(true);
    try {
      if (tenantId && period) await fillPayouts(tenantId, isStale);
    } catch {
      if (!isStale()) setLoadError("Could not load payouts. Please try again.");
    } finally {
      if (!isStale()) setLoadingPayouts(false);
    }
  });

  const rosterKey = JSON.stringify(coaches.map(c => [c.id, c.name]));
  useEffect(() => {
    void loadPayouts();
  }, [tenantId, period, rosterKey, loadPayouts]);

  const pending = useRef(false);
  async function writePayout(id?: string) {
    if (!tenantId || !period || pending.current || loadingPayouts || (id !== undefined && loadError)) return;
    const paying = payouts.find(p => p.id === id && p.grossOk && p.status === "draft");
    if (id !== undefined && !paying) return;
    pending.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const { error, status } = !paying
        ? await rpc.generateCoachPayouts({ p_tenant_id: tenantId, p_period_month: period })
        : await rpc.markPayoutPaid({ p_payout_id: paying.id, p_expected: paying.gross_amount });
      if (unknownWriteOutcome(status)) throw new Error("Unknown payroll outcome");
      if (error) {
        if (paying) await loadPayouts();
        setMessage(`Could not ${id === undefined ? "run payroll" : "mark paid"}: ${error.message}`);
        return;
      }
      await loadPayouts();
      setMessage(id === undefined
        ? "Payroll calculated. Draft payouts recalculate every run."
        : "Marked paid and frozen. A later correction to this month becomes an adjustment on the next one.");
    } catch {
      setPayouts([]);
      setLoadError("Connection lost. Retry to check whether the payout changed before trying again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return {
    period,
    setPeriod: (next: string) => {
      if (next === period) return;
      setLoadingPayouts(true);
      setPayouts([]);
      setMessage(null);
      setPeriod(next);
    },
    payouts,
    loadError,
    loadingPayouts,
    expanded, setExpanded,
    handleRun: () => writePayout(),
    handleMarkPaid: (id: string) => writePayout(id),
    retry: loadPayouts,
  };
}
