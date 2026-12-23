"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAccounting } from "./domain/useAccounting";
import { MonthPicker } from "./ui/MonthPicker";
import { Figures } from "./ui/Figures";

export default function AccountingPage() {
  const {
    isOwner,
    canOpenInvoices,
    months,
    monthsLoaded,
    selected,
    setSelected,
    summary,
    loadingSummary,
    error,
  } = useAccounting();

  if (isOwner === null) {
    return error ? (
      <div>
        <PageHeader title="Accounting" />
        <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          {error}
        </p>
      </div>
    ) : (
      <p className="text-body text-ink-muted">Loading…</p>
    );
  }
  if (isOwner === false) {
    return (
      <div>
        <PageHeader title="Accounting" />
        <div
          className="rounded-card border border-border bg-ground p-6 text-body text-ink-secondary"
          data-testid="owner-only-notice"
        >
          <strong className="text-ink">Not in your role.</strong> The
          accounting figures — revenue, wages and net — are visible to the
          business owner and to roles that include Accounting.
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Accounting" />

      {months.length > 0 && (
        <div className="mb-4 flex">
          <MonthPicker months={months} selected={selected} onSelect={setSelected} />
        </div>
      )}

      {error && (
        <p className="mb-5 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          {error}
        </p>
      )}

      {!monthsLoaded ? (
        <p className="text-body text-ink-muted">Loading figures…</p>
      ) : months.length === 0 ? (
        error ? null : (
          <div data-testid="no-months">
            <EmptyState
              title="No closed months yet — figures appear after your first billing run."
              action={canOpenInvoices && (
                <Link href="/invoices" className="font-medium text-primary hover:underline">Go to Monthly invoices</Link>
              )}
            />
          </div>
        )
      ) : loadingSummary || !summary ? (
        <p className="text-body text-ink-muted">Loading figures…</p>
      ) : (
        <Figures summary={summary} month={selected ?? ""} />
      )}
    </div>
  );
}
