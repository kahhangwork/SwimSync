"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAccounting } from "./domain/useAccounting";
import { MonthPicker } from "./ui/MonthPicker";
import { Figures } from "./ui/Figures";

export default function AccountingPage() {
  const {
    isOwner,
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
      <PageHeader
        title="Accounting"
        subtitle="What the business earned and paid out, per closed month"
        action={
          months.length > 0 ? (
            <MonthPicker months={months} selected={selected} onSelect={setSelected} />
          ) : null
        }
      />

      {error && (
        <p className="mb-5 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          {error}
        </p>
      )}

      {!monthsLoaded ? (
        <p className="text-body text-ink-muted">Loading figures…</p>
      ) : months.length === 0 ? (
        error ? null : (
          <div
            className="rounded-card border border-border bg-ground p-6 text-body text-ink-secondary"
            data-testid="no-months"
          >
            No closed months yet — figures appear after your first billing run.
          </div>
        )
      ) : loadingSummary || !summary ? (
        <p className="text-body text-ink-muted">Loading figures…</p>
      ) : (
        <Figures summary={summary} />
      )}
    </div>
  );
}
