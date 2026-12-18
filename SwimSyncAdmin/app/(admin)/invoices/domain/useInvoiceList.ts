import { useEffect, useState } from "react";
import { exportCsv } from "@/lib/csv";
import { todayInSg } from "@/lib/lessonDates";
import { buildReminderMessage, buildWaLink } from "@/lib/waMessage";
import { useTableSort } from "@/components/Table";
import { invoiceTag } from "@/lib/invoiceTag";
import { useDebouncedValue } from "@/components/useDebouncedValue";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { ROW_LIMIT, INVOICE_CSV_COLUMNS } from "../constants";
import type { InvoiceRow, SearchField } from "../types";
import * as repo from "../dao/invoices.repo";
import * as rpc from "../dao/invoices.rpc";
import {
  mapInvoiceRow,
  filterInvoices,
  invoiceLink,
  coversSearch,
  matchingSearch,
  outstandingSummary,
} from "./invoiceRows";

const PAY_UNREACHABLE =
  "Could not reach the server. Reload to see whether this invoice was marked paid.";

export function useInvoiceList() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("parent");
  const debouncedSearch = useDebouncedValue(search);
  const [capped, setCapped] = useState(false);
  const [loadedTerm, setLoadedTerm] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [markingPaid, setMarkingPaid] = useState<string | null>(null);
  const [payError, setPayError] = useState<{ invoiceId: string; message: string } | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [dueTarget, setDueTarget] = useState<InvoiceRow | null>(null);
  const [savingDue, setSavingDue] = useState(false);
  const [dueError, setDueError] = useState<string | null>(null);

  const load = useGuardedLoad(async (isStale) => {
    setLoading(true);
    setPayError(null);
    const term = search.trim();

    const { data, error } = await repo.fetchInvoices(term, searchField);
    if (isStale()) return;
    if (error) {
      setLoadError(error.message);
      setInvoices([]);
      setCapped(false);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setCapped((data ?? []).length >= ROW_LIMIT);
    setLoadedTerm(searchField === "parent" ? term : "");
    setInvoices((data ?? []).map(mapInvoiceRow));
    setLoading(false);
  });

  useEffect(() => {
    void load();
  }, [debouncedSearch, searchField]);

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
      setInvoices((prev) =>
        prev.map((row) => (row.id === inv.id ? { ...row, reminded_at: stamp } : row))
      );
    }
  }

  async function handleMarkPaid(invoiceId: string) {
    setMarkingPaid(invoiceId);
    setPayError(null);
    const { error } = await rpc.confirmInvoicePaid(invoiceId);
    setMarkingPaid(null);
    if (error) {
      setPayError({
        invoiceId,
        message: error.code ? `Not marked paid: ${error.message}.` : PAY_UNREACHABLE,
      });
      return;
    }
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === invoiceId ? { ...inv, status: "paid" } : inv))
    );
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
    await load();
  }

  function copyLink(inv: InvoiceRow) {
    navigator.clipboard?.writeText(invoiceLink(inv));
    setCopiedLink(inv.id);
    setTimeout(() => setCopiedLink(null), 1500);
  }

  const filtered = filterInvoices(invoices, searchField, search, statusFilter);

  const sort = useTableSort<InvoiceRow>({
    key: "billing_month",
    dir: "desc",
    accessors: {
      status: (inv) => invoiceTag(inv),
    },
  });
  const visible = sort.apply(filtered);

  function handleExportCsv() {
    const res = exportCsv(`invoices-${todayInSg()}.csv`, visible, INVOICE_CSV_COLUMNS, {
      sourceCount: invoices.length,
    });
    setExportNotice(
      res.ok
        ? null
        : `Too many invoices to export at once (the list is capped at ${res.cap}). ` +
            `Narrow it with the status filter, search, or a month, then export again.`
    );
  }

  return {
    invoices,
    loading,
    search,
    setSearch,
    summaryKnown: loadError === null && !(loading && invoices.length === 0) && coversSearch(loadedTerm, searchField, search),
    searchField,
    setSearchField,
    capped,
    loadError,
    statusFilter,
    setStatusFilter,
    exportNotice,
    markingPaid,
    payError,
    queueOpen,
    setQueueOpen,
    copiedLink,
    copyLink,
    dueTarget,
    savingDue,
    dueError,
    openChangeDue,
    closeChangeDue,
    handleChangeDue,
    load,
    handleWhatsApp,
    handleMarkPaid,
    handleExportCsv,
    filtered,
    sort,
    visible,
    summary: outstandingSummary(matchingSearch(invoices, searchField, search)),
  };
}
