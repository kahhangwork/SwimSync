import { useState, useEffect } from "react";
import { useLocalSearchParams } from "expo-router";
import { confirmAction } from "@/lib/confirm";
import { useAppStore } from "@/store/useAppStore";
import {
  fetchInvoiceDetail,
  fetchAppliedCreditNotes,
  fetchPackageApplications,
  fetchSessionCoach,
} from "../dao/invoiceDetail.repo";
import { claimInvoicePaid } from "../dao/invoiceDetail.rpc";
import type { InvoiceDetail } from "../types";
import { fundingByItem } from "./invoiceFunding";
import { invoiceDetailOf } from "./invoiceDetailFormat";

export function useInvoiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  function claimPaid() {
    if (!invoice || claiming) return;
    confirmAction(
      "Mark as paid?",
      "This tells your coach you've made the PayNow transfer. They'll confirm it against their bank account.",
      async () => {
        setClaiming(true);
        const { data, error } = await claimInvoicePaid(invoice.id);
        setClaiming(false);
        if (error) {
          showToast("Couldn't record that — please try again.", "error");
          return;
        }
        setInvoice((prev) =>
          prev?.id === invoice.id ? { ...prev, paid_claimed_at: data as string } : prev
        );
        showToast("Noted — your coach will confirm the payment.", "success");
      },
      "I've paid"
    );
  }

  useEffect(() => {
    let stale = false;
    async function load() {
      setLoading(true);

      const { data: inv } = await fetchInvoiceDetail(id);
      if (stale) return;

      if (!inv) {
        setLoading(false);
        return;
      }

      const { data: cns } = await fetchAppliedCreditNotes(id);

      const itemIds = (inv.invoice_items ?? []).map((it) => it.id);
      const { data: apps } = itemIds.length
        ? await fetchPackageApplications(itemIds)
        : { data: [] };
      const funded = fundingByItem(apps ?? []);

      let coachId: string | null = null;
      if (inv.invoice_items?.length > 0) {
        const firstItem = inv.invoice_items[0];
        const { data: ls } = await fetchSessionCoach(firstItem.lesson_session_id);
        coachId = ls?.classes?.coach_id ?? null;
      }

      if (stale) return;
      setInvoice(invoiceDetailOf(inv, cns, funded, coachId));

      setLoading(false);
    }

    load();
    return () => {
      stale = true;
    };
  }, [id]);

  return { invoice, loading, claiming, claimPaid };
}
