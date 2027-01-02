import { useLayoutEffect, useRef, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useNotReceived } from "@/components/useNotReceived";
import { useServerTable } from "@/components/useServerTable";
import { completeTable } from "@/lib/tableQuery";
import { todayInSg } from "@/lib/lessonDates";
import { buildReminderMessage, buildWaLink } from "@/lib/waMessage";
import { INVOICE_CSV_COLUMNS } from "../constants";
import type { InvoiceQuery, InvoiceRow, SearchField } from "../types";
import * as repo from "../dao/invoices.repo";
import * as rpc from "../dao/invoices.rpc";
import { fetchInvoicePage, fetchInvoiceChoices } from "../dao/invoicePage.rpc";
import { invoiceLink, outstandingSummary } from "./invoiceRows";

const initial: InvoiceQuery = {
  search: "", searchField: "parent", filters: {}, sort: { key: "billing_month", dir: "desc" },
  offset: 0, limit: 50,
};
const unpaid = ["Outstanding", "Overdue", "Claimed"];
const toRemind = ["Outstanding", "Overdue"];
const empty = outstandingSummary([]);

const PAY_UNREACHABLE =
  "Could not reach the server. Reload to see whether this invoice was marked paid.";

export function useInvoiceList() {
  const table = useServerTable(initial, fetchInvoicePage, fetchInvoiceChoices);
  const { page, query, change, reload, pending } = table;
  const statuses = query.filters.status ?? [];
  const statusFilter = !statuses.length ? "All"
    : statuses.length === unpaid.length && unpaid.every(tag => statuses.includes(tag)) ? "Outstanding"
    : statuses.length === 1 && statuses[0] !== "Outstanding" ? statuses[0] ?? "" : "";
  const invoices = page?.rows ?? [];
  const [queueRows, setQueueRows] = useState<InvoiceRow[]>([]);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const showingQueue = useRef(false);
  const refreshAfterQueue = useRef(false);
  const paying = useRef(new Set<string>());
  const [markingPaid, setMarkingPaid] = useState(new Set<string>());
  const [payErrors, setPayErrors] = useState(new Map<string, string>());
  const [rewardEmailFailed, setRewardEmailFailed] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [dueTarget, setDueTarget] = useState<InvoiceRow | null>(null);
  const [savingDue, setSavingDue] = useState(false);
  const [dueError, setDueError] = useState<string | null>(null);

  function closeQueue() {
    showingQueue.current = false;
    setQueueOpen(false);
    setQueueRows([]);
    if (refreshAfterQueue.current) reload();
    refreshAfterQueue.current = false;
  }

  const loadQueue = useGuardedLoad(async (isStale, open: boolean) => {
    if (!open) return;
    const current = () => !isStale();
    setQueueLoading(true);
    setQueueError(null);
    setQueueRows([]);
    try {
      const rows = await completeTable(
        (offset, limit) => fetchInvoicePage({ ...query, filters: { status: toRemind }, offset, limit }),
        row => row.id, current,
      );
      if (!current()) return;
      if (rows.some(row => row.status !== "outstanding")) throw new Error();
      setQueueRows(rows);
      showingQueue.current = true;
      setQueueOpen(true);
    } catch {
      if (current()) setQueueError("Could not load all unpaid invoices. Refresh and try again.");
    } finally {
      if (current()) setQueueLoading(false);
    }
  });

  function openQueue() {
    if (page && !pending && !queueLoading) return loadQueue(true);
  }

  useLayoutEffect(() => {
    showingQueue.current = false;
    refreshAfterQueue.current = false;
    setQueueOpen(false);
    setQueueRows([]);
    setQueueLoading(false);
    setQueueError(null);
    return () => { void loadQueue(false); };
  }, [query, pending, loadQueue]);

  async function handleWhatsApp(inv: InvoiceRow, businessName: string) {
    if (!inv.wa_number) return;
    const message = buildReminderMessage({
      businessName,
      studentNames: inv.student_name_list,
      billingMonth: inv.billing_month,
      amount: inv.net_amount,
      link: invoiceLink(inv),
      reference: inv.reference_number,
      dueDate: inv.due_date,
      isOverdue: inv.is_overdue,
    });
    window.open(buildWaLink(inv.wa_number, message), "_blank", "noopener");
    const stamp = new Date().toISOString();
    const { error } = await repo.updateInvoiceReminded(inv.id, stamp);
    if (!error) {
      const update = (rows: InvoiceRow[]) =>
        rows.map(row => row.id === inv.id ? { ...row, reminded_at: stamp } : row);
      table.setRows(update);
      setQueueRows(update);
      if (showingQueue.current) refreshAfterQueue.current = true;
      else reload();
    }
  }

  async function thankReferrer(invoiceId: string) {
    const { data, error } = await repo.fetchReferralSwitch(invoiceId);
    if (error) return false;
    if (!data?.tenants?.referral_invoice_enabled) return true;
    const sent = await rpc.emailRewardEarnedBy(invoiceId);
    return !sent.error && (sent.data?.sent !== false || ["no reward earned", "referrals are off"].includes(sent.data.reason ?? ""));
  }

  async function handleMarkPaid(invoiceId: string) {
    if (pending || paying.current.has(invoiceId)) return;
    paying.current.add(invoiceId);
    setMarkingPaid(new Set(paying.current));
    setPayErrors(previous => {
      const next = new Map(previous);
      next.delete(invoiceId);
      return next;
    });
    try {
      const { error } = await rpc.confirmInvoicePaid(invoiceId);
      if (error) {
        const message = error.code ? `Not marked paid: ${error.message}.` : PAY_UNREACHABLE;
        setPayErrors(previous => new Map(previous).set(invoiceId, message));
        return;
      }
      table.setRows(rows => rows.map(row => row.id === invoiceId ? { ...row, status: "paid" } : row));
      reload();
      setRewardEmailFailed(false);
      thankReferrer(invoiceId).then((ok) => setRewardEmailFailed(!ok), () => setRewardEmailFailed(true));
    } catch {
      setPayErrors(previous => new Map(previous).set(invoiceId, PAY_UNREACHABLE));
    } finally {
      paying.current.delete(invoiceId);
      setMarkingPaid(new Set(paying.current));
    }
  }

  const notReceived = useNotReceived((id, claimedAt) => rpc.markInvoiceNotReceived(id, claimedAt), reload);

  function openNotReceived(inv: InvoiceRow) {
    if (!inv.paid_claimed_at) return;
    notReceived.open({ ...inv, amount: inv.net_amount, paid_claimed_at: inv.paid_claimed_at });
  }

  function openChangeDue(inv: InvoiceRow) {
    setDueError(null);
    setDueTarget(inv);
  }

  function closeChangeDue() {
    setDueTarget(null);
    setDueError(null);
  }

  async function handleChangeDue(newDate: string, reason: string) {
    if (!dueTarget) return;
    setSavingDue(true);
    setDueError(null);
    const { error } = await rpc.changeInvoiceDueDate(dueTarget.id, newDate, reason);
    setSavingDue(false);
    if (error) {
      setDueError(error.message);
      return;
    }
    setDueTarget(null);
    reload();
  }

  function copyLink(inv: InvoiceRow) {
    navigator.clipboard?.writeText(invoiceLink(inv));
    setCopiedLink(inv.id);
    setTimeout(() => setCopiedLink(null), 1500);
  }

  return {
    ...table,
    invoices, visible: invoices, load: reload, loadError: table.error,
    search: query.search, setSearch: (search: string) => change({ search }),
    searchField: query.searchField, setSearchField: (searchField: SearchField) => change({ searchField }),
    summaryKnown: !!page?.summary && !pending, summary: page?.summary ?? empty,
    statusFilter,
    setStatusFilter(value: string) {
      const filters = { ...query.filters };
      if (value === "All") delete filters.status;
      else filters.status = value === "Outstanding" ? unpaid : [value];
      change({ filters });
    },
    handleExportCsv: () => table.exportAll(`invoices-${todayInSg()}.csv`, INVOICE_CSV_COLUMNS),
    notReceived, openNotReceived, markingPaid, payErrors, rewardEmailFailed, queueRows, queueError, queueLoading, openQueue, queueOpen, closeQueue,
    copiedLink, copyLink, dueTarget, savingDue, dueError, openChangeDue, closeChangeDue,
    handleChangeDue, handleWhatsApp, handleMarkPaid,
  };
}
