import { useState } from "react";
import type { PendingDebit } from "../types";
import * as repo from "../dao/invoices.repo";
import * as rpc from "../dao/invoices.rpc";

export function usePendingDebits(tenantId: string | null) {
  const [pendingDebits, setPendingDebits] = useState<PendingDebit[]>([]);
  const [writingOff, setWritingOff] = useState<string | null>(null);
  const [pendingDebitError, setPendingDebitError] = useState<string | null>(null);

  async function loadPendingDebits(tid: string) {
    const { data, error } = await repo.fetchPendingDebits(tid);
    if (error) {
      setPendingDebitError(error.message);
      setPendingDebits([]);
      return;
    }
    setPendingDebitError(null);
    setPendingDebits(
      (data ?? []).map((row) => ({
        parent_id: row.parent_id,
        tenant_id: row.tenant_id,
        parent_name: row.parents?.profiles?.full_name ?? "—",
        debit_balance: Number(row.debit_balance ?? 0),
      }))
    );
  }

  async function handleWriteOff(row: PendingDebit) {
    const reason = window.prompt(
      `Write off S$${row.debit_balance.toFixed(2)} owed by ${row.parent_name}?\n\n` +
        `This clears the pending charge in SwimChapter. Collect any money owed ` +
        `directly (PayNow/cash) first. Enter a reason for the record:`
    );
    if (reason === null) return;
    if (reason.trim() === "") {
      setPendingDebitError("A reason is required to write off a balance.");
      return;
    }
    const key = `${row.parent_id}:${row.tenant_id}`;
    setWritingOff(key);
    const { error } = await rpc.writeOffParentBalance(
      row.parent_id,
      row.tenant_id,
      reason.trim()
    );
    setWritingOff(null);
    if (error) {
      setPendingDebitError(error.message);
      return;
    }
    setPendingDebitError(null);
    if (tenantId) await loadPendingDebits(tenantId);
  }

  return {
    pendingDebits,
    writingOff,
    pendingDebitError,
    loadPendingDebits,
    handleWriteOff,
  };
}
