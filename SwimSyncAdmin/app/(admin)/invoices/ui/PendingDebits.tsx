"use client";

import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import type { PendingDebit } from "../types";

export function PendingDebits({
  pendingDebits,
  writingOff,
  pendingDebitError,
  onWriteOff,
}: {
  pendingDebits: PendingDebit[];
  writingOff: string | null;
  pendingDebitError: string | null;
  onWriteOff: (row: PendingDebit) => void;
}) {
  return (
    <>
      {pendingDebitError && (
        <p
          data-testid="pending-debit-error"
          className="mb-5 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text"
        >
          {pendingDebitError}
        </p>
      )}

      {pendingDebits.length > 0 && (
        <div
          data-testid="pending-debits"
          className="mb-5 rounded-card border border-status-info-border bg-status-info-bg p-4"
        >
          <p className="text-body font-semibold text-status-info-text">
            Pending charges — not yet invoiced<InfoTip about="pending charges" text="Correcting a paid invoice can leave a balance due." />
          </p>
          <p className="mt-1 text-label text-status-info-text">
            This amount goes on the next invoice automatically. If there won’t be one, collect it directly before writing it off here.
          </p>

          <ul className="mt-3 space-y-3">
            {pendingDebits.map((row) => {
              const key = `${row.parent_id}:${row.tenant_id}`;
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-status-info-border bg-surface px-3 py-2.5"
                >
                  <p className="text-body font-semibold text-ink">
                    {row.parent_name}
                    <span className="ml-2 font-normal text-ink-secondary">
                      owes S${row.debit_balance.toFixed(2)}
                    </span>
                  </p>
                  <Button
                    variant="outline"
                    disabled={writingOff === key}
                    onClick={() => onWriteOff(row)}
                  >
                    Write off
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
