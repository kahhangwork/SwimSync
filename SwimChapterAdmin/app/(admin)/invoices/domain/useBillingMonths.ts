import { useState } from "react";
import { readEverCharged } from "@/lib/chargeTerms.repo";
import { previousBillingMonth, todayInSg } from "@/lib/lessonDates";
import {
  INVOICE_MONTH_WINDOW,
  deriveBillingMonths,
  mapBillingRun,
  monthsBefore,
  runDayOf,
  stillUnclaimed,
  type BillingMonthRow,
  type BillingPeriod,
  type MonthFunding,
  type RunUnclaimedStudent,
} from "@/lib/billingMonths";
import * as repo from "../dao/invoices.repo";
import * as rpc from "../dao/invoices.rpc";
import * as api from "../dao/invoices.api";
import {
  resendInvoiceReasonLabel,
  toUndeliveredEmail,
  type UndeliveredEmail,
} from "./undeliveredEmails";

export function useBillingMonths() {
  const [rows, setRows] = useState<BillingMonthRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [staleNote, setStaleNote] = useState<{ month: string; text: string } | null>(null);
  const [undelivered, setUndelivered] = useState<UndeliveredEmail[]>([]);
  const [undeliveredError, setUndeliveredError] = useState<string | null>(null);
  const [resendingInvoice, setResendingInvoice] = useState<Set<string>>(new Set());
  const [resendInvoiceError, setResendInvoiceError] = useState<Record<string, string>>({});

  async function loadUndelivered(tenantId: string) {
    const { data, error } = await repo.fetchMayNotHaveArrived(tenantId);
    if (error) {
      setUndeliveredError(error.message);
      return;
    }
    setUndeliveredError(null);
    setUndelivered((data ?? []).map(toUndeliveredEmail));
  }

  async function resendInvoice(invoiceId: string) {
    setResendingInvoice((prev) => new Set(prev).add(invoiceId));
    setResendInvoiceError((prev) => {
      const { [invoiceId]: _drop, ...rest } = prev;
      return rest;
    });
    const done = () =>
      setResendingInvoice((prev) => {
        const next = new Set(prev);
        next.delete(invoiceId);
        return next;
      });
    const fail = (text: string) => {
      done();
      setResendInvoiceError((prev) => ({ ...prev, [invoiceId]: text }));
    };

    const {
      data: { session },
    } = await repo.getSession();
    if (!session) return fail("Your session has expired. Sign in again.");

    const { ok, status, json } = await api.resendInvoiceEmail(session.access_token, invoiceId);
    if (!ok) return fail(json.error ?? `Not sent (HTTP ${status}).`);
    done();

    if (json.sent || json.reason === "nothing to send") {
      setUndelivered((prev) => prev.filter((u) => u.invoiceId !== invoiceId));
      return;
    }
    setResendInvoiceError((prev) => ({
      ...prev,
      [invoiceId]: resendInvoiceReasonLabel(json.reason ?? "unknown"),
    }));
  }

  async function load(tenantId: string) {
    setStaleNote(null);
    void loadUndelivered(tenantId);
    const latestBillableMonth = previousBillingMonth();
    const [tenant, periods, runs, invoices, funding, charged] = await Promise.all([
      repo.fetchTenant(tenantId),
      repo.fetchBillingPeriods(tenantId),
      repo.fetchBillingRuns(tenantId),
      repo.fetchInvoiceMonths(
        tenantId,
        monthsBefore(latestBillableMonth, INVOICE_MONTH_WINDOW)
      ),
      rpc.packageMonthFunding(tenantId),
      Promise.resolve(readEverCharged(tenantId)).catch(() => null),
    ]);
    const error = tenant.error ?? periods.error ?? runs.error ?? invoices.error;
    if (error) {
      setLoadError(error.message);
      setLoaded(true);
      return;
    }
    setLoadError(null);
    setRows(
      deriveBillingMonths({
        periods: (periods.data ?? []) as BillingPeriod[],
        runs: (runs.data ?? []).map(mapBillingRun),
        invoiceMonths: [
          ...new Set((invoices.data ?? []).map((i) => i.billing_month as string)),
        ],
        latestBillableMonth,
        todaySg: todayInSg(),
        runDay: runDayOf(tenant.data?.invoice_run_day),
        funding: funding.error ? [] : ((funding.data ?? []) as MonthFunding[]),
        everCharged: !charged || !!charged.error || !!charged.data,
      })
    );
    setLoaded(true);
  }

  async function currentUnclaimed(
    students: RunUnclaimedStudent[] | null
  ): Promise<RunUnclaimedStudent[] | null> {
    const ids = (students ?? []).map((s) => s.student_id);
    if (!ids.length) return [];
    const [claimed, settled] = await Promise.all([
      repo.fetchClaimedStudentIds(ids),
      repo.fetchLiveSettlements(ids),
    ]);
    if (claimed.error || settled.error) return null;
    const through = new Map<string, string>();
    for (const r of settled.data ?? []) {
      const id = r.student_id as string;
      const d = r.settled_through as string;
      if (!through.has(id) || d > through.get(id)!) through.set(id, d);
    }
    return stillUnclaimed(
      students,
      new Set((claimed.data ?? []).map((r) => r.student_id as string)),
      through
    );
  }

  async function openUnclaimed(
    row: BillingMonthRow,
    setGenMonth: (m: string) => void,
    setUnclaimed: (rows: RunUnclaimedStudent[]) => void
  ) {
    setGenMonth(row.month);
    const current = await currentUnclaimed(row.recentRuns[0]?.unclaimed_students ?? null);
    if (current === null) {
      setStaleNote({
        month: row.month,
        text: "Could not check who is still unclaimed. Reload the page and try again.",
      });
    } else if (!current.length) {
      setStaleNote({
        month: row.month,
        text: "Everyone on this list has been claimed or settled since the last run. Generate this month again to refresh.",
      });
    } else {
      setStaleNote(null);
      setUnclaimed(current);
    }
  }

  return {
    rows,
    loaded,
    loadError,
    showAll,
    setShowAll,
    expanded,
    setExpanded,
    staleNote,
    load,
    openUnclaimed,
    undelivered,
    undeliveredError,
    resendingInvoice,
    resendInvoiceError,
    resendInvoice,
  };
}
