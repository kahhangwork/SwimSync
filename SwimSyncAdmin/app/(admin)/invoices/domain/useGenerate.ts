import { useState } from "react";
import {
  todayInSg,
  monthBounds,
  previousBillingMonth,
} from "@/lib/lessonDates";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { computeClassCoverage, type ClassCoverage } from "@/lib/classCoverage";
import { UNPRICED, WRITE_FAILED, WRITE_FAILED_FALLBACK } from "@/lib/billingMonths";
import type { UnclaimedStudent, UnpricedClass } from "../types";
import * as repo from "../dao/invoices.repo";
import { generateInvoices } from "../dao/invoices.api";
import { formatBillingMonth } from "./invoiceRows";

type BlockedLesson = {
  class_id: string;
  class_title: string;
  session_date: string;
  unmarked_student_count: number;
};

export function useGenerate({
  tenantId,
  setUnclaimed,
  setUnpriced,
  afterGenerate,
  afterAnyRun,
}: {
  tenantId: string | null;
  setUnclaimed: (rows: UnclaimedStudent[]) => void;
  setUnpriced: (rows: UnpricedClass[], noParent: UnclaimedStudent[]) => void;
  afterGenerate: () => Promise<void>;
  afterAnyRun?: () => void;
}) {
  const latestBillableMonth = previousBillingMonth();
  const [genMonth, setGenMonth] = useState(latestBillableMonth);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [blockedLessons, setBlockedLessons] = useState<BlockedLesson[]>([]);
  const [coverage, setCoverage] = useState<ClassCoverage[] | null>(null);
  const [checkingCoverage, setCheckingCoverage] = useState(false);
  const [coverageError, setCoverageError] = useState<string | null>(null);

  const loadCoverage = useGuardedLoad(async (isStale, billingMonth: string) => {
    if (!tenantId) return;

    setCheckingCoverage(true);
    setCoverage(null);
    setCoverageError(null);

    try {
      const bounds = monthBounds(billingMonth);

      const classesRes = await repo.fetchCoverageClasses(tenantId);
      if (classesRes.error) throw classesRes.error;

      const classIds = (classesRes.data ?? []).map((c) => c.id);
      if (classIds.length === 0) {
        if (!isStale()) {
          setCoverage([]);
          setCheckingCoverage(false);
        }
        return;
      }

      const [enrolmentsRes, sessionsRes, bookingsRes, makeupsRes] =
        await Promise.all([
          repo.fetchEnrolments(classIds),
          repo.fetchSessions(classIds, bounds.start, bounds.end),
          repo.fetchTrialBookings(classIds, bounds.start, bounds.end),
          repo.fetchMakeupBookings(classIds, bounds.start, bounds.end),
        ]);
      if (enrolmentsRes.error) throw enrolmentsRes.error;
      if (sessionsRes.error) throw sessionsRes.error;
      if (bookingsRes.error) throw bookingsRes.error;
      if (makeupsRes.error) throw makeupsRes.error;

      const sessionIds = (sessionsRes.data ?? []).map((s) => s.id);
      const attendanceRes = sessionIds.length
        ? await repo.fetchAttendance(sessionIds)
        : { data: [], error: null };
      if (attendanceRes.error) throw attendanceRes.error;

      if (isStale()) return;
      setCoverage(
        computeClassCoverage(
          classesRes.data ?? [],
          enrolmentsRes.data ?? [],
          sessionsRes.data ?? [],
          attendanceRes.data ?? [],
          billingMonth,
          todayInSg(),
          [...(bookingsRes.data ?? []), ...(makeupsRes.data ?? [])]
        )
      );
    } catch (e) {
      if (isStale()) return;
      setCoverageError(
        e instanceof Error ? e.message : "could not read attendance"
      );
    } finally {
      if (!isStale()) setCheckingCoverage(false);
    }
  });

  function openConfirm() {
    setGenResult(null);
    setShowConfirm(true);
    void loadCoverage(genMonth);
  }

  async function handleGenerate() {
    setGenerating(true);
    setGenResult(null);
    const {
      data: { session },
    } = await repo.getSession();
    try {
      const { ok, json } = await generateInvoices(session?.access_token ?? "", genMonth);
      if (!ok) {
        setGenResult(`Error: ${json.error ?? "generation failed"}`);
      } else if (json.status === "incomplete_attendance") {
        setBlockedLessons(json.blocking ?? []);
        setUnclaimed(json.unclaimed_students ?? []);
        setGenResult(null);
      } else if (json.status === UNPRICED && json.unpriced?.length) {
        setUnpriced(json.unpriced, json.unclaimed_students ?? []);
        setGenResult(null);
      } else if (json.status === "nothing_to_bill") {
        setGenResult(
          `No lessons are recorded for ${formatBillingMonth(genMonth)}, so ` +
            `there is nothing to invoice. The month is still open — generate ` +
            `again once attendance has been marked.`
        );
      } else if (json.status === "already_complete") {
        setGenResult(
          `${formatBillingMonth(genMonth)} is already complete and closed — ` +
            `no invoices were generated. Nothing further is needed.`
        );
      } else if (json.status === "month_not_ended") {
        setGenResult(`Error: ${json.message ?? "That month has not ended yet."}`);
      } else if (json.status === WRITE_FAILED) {
        setUnclaimed(json.unclaimed_students ?? []);
        setGenResult(
          `Error: ${json.message ?? WRITE_FAILED_FALLBACK} ` +
            `Created ${json.invoices_created ?? 0} invoice(s) for ${formatBillingMonth(genMonth)}.`
        );
        await afterGenerate();
      } else if (Number(json.unclaimed_billable ?? 0) > 0) {
        setUnclaimed(json.unclaimed_students ?? []);
        const n = Number(json.unclaimed_billable);
        setGenResult(
          `Created ${json.invoices_created ?? 0} invoice(s) for ${formatBillingMonth(
            genMonth
          )}. Month left open — ${n} billable lesson${
            n === 1 ? "" : "s"
          } have no parent account to bill.`
        );
        await afterGenerate();
      } else if (
        Number(json.invoices_created ?? 0) === 0 &&
        !json.sealed &&
        Number(json.parents_deferred ?? 0) === 0
      ) {
        setGenResult(
          `Error: generation did not complete (${json.status ?? "unknown status"}). ` +
            `${json.message ?? "No invoices were created."}`
        );
      } else {
        const deferred = Number(json.parents_deferred ?? 0);
        const unclaimedCount = Number(json.unclaimed_billable ?? 0);
        setUnclaimed(json.unclaimed_students ?? []);
        setGenResult(
          `Created ${json.invoices_created ?? 0} invoice(s) for ${formatBillingMonth(
            genMonth
          )}.` +
            (deferred > 0
              ? ` ${deferred} parent(s) deferred — a class they're in still has unmarked attendance.`
              : "") +
            (json.sealed
              ? " This month is complete and now closed."
              : unclaimedCount > 0
              ?
                ` Month left open — ${unclaimedCount} billable lesson(s) have no parent account to bill.`
              : " Month left open — some attendance is still unmarked.")
        );
        await afterGenerate();
      }
    } catch (e) {
      setGenResult(`Error: ${String(e)}`);
    }
    afterAnyRun?.();
    setGenerating(false);
  }

  const hasGaps = (coverage ?? []).some((c) => c.missingDates.length > 0);

  return {
    genMonth,
    setGenMonth,
    latestBillableMonth,
    generating,
    genResult,
    setGenResult,
    showConfirm,
    setShowConfirm,
    blockedLessons,
    setBlockedLessons,
    coverage,
    checkingCoverage,
    coverageError,
    hasGaps,
    openConfirm,
    handleGenerate,
  };
}
