"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp } from "@/lib/lessonDates";
import {
  formatRunStamp,
  monthLabel,
  monthTone,
  reasonFor,
  visibleMonths,
  WRITE_FAILED,
  type BillingMonthRow,
  type BillingRun,
} from "@/lib/billingMonths";
import {
  groupByMonth,
  mayNotHaveArrivedLabel,
  type UndeliveredEmail,
} from "../domain/undeliveredEmails";

type UndeliveredProps = {
  undelivered: UndeliveredEmail[];
  undeliveredError: string | null;
  resendingInvoice: Set<string>;
  resendInvoiceError: Record<string, string>;
  onResendInvoice: (invoiceId: string) => void;
};

export function BillingMonthsCard({
  rows,
  loaded,
  loadError,
  showAll,
  setShowAll,
  expanded,
  setExpanded,
  staleNote,
  onSelectMonth,
  onOpenUnclaimed,
  onOpenBlocked,
  ...undeliveredProps
}: {
  rows: BillingMonthRow[];
  loaded: boolean;
  loadError: string | null;
  showAll: boolean;
  setShowAll: (b: boolean) => void;
  expanded: string | null;
  setExpanded: (m: string | null) => void;
  staleNote: { month: string; text: string } | null;
  onSelectMonth: (month: string) => void;
  onOpenUnclaimed: (row: BillingMonthRow) => void;
  onOpenBlocked: (row: BillingMonthRow) => void;
} & UndeliveredProps) {
  if (!loaded) return null;
  const { visible, hiddenCount } = visibleMonths(rows, showAll);
  const byMonth = groupByMonth(undeliveredProps.undelivered);
  const shown = new Set(visible.map((r) => r.month));
  const offscreen = undeliveredProps.undelivered.filter((u) => !shown.has(u.billingMonth)).length;

  return (
    <div
      data-testid="billing-months"
      className="mb-5 rounded-card border border-border bg-surface p-4"
    >
      <p className="text-headline font-semibold text-ink">Billing months</p>

      {loadError ? (
        <p className="mt-2 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          Could not load billing months: {loadError}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-divider">
          {visible.map((row) => (
            <MonthRow
              key={row.month}
              row={row}
              isExpanded={expanded === row.month}
              onToggle={() => setExpanded(expanded === row.month ? null : row.month)}
              note={staleNote?.month === row.month ? staleNote.text : null}
              onSelectMonth={onSelectMonth}
              onOpenUnclaimed={onOpenUnclaimed}
              onOpenBlocked={onOpenBlocked}
              undelivered={byMonth.get(row.month) ?? []}
              resendingInvoice={undeliveredProps.resendingInvoice}
              resendInvoiceError={undeliveredProps.resendInvoiceError}
              onResendInvoice={undeliveredProps.onResendInvoice}
            />
          ))}
        </ul>
      )}

      {!loadError && offscreen > 0 && (
        <p className="mt-2 text-label text-status-warning-text">
          {mayNotHaveArrivedLabel(offscreen)} in months not shown
          {!showAll && (
            <>
              {" — "}
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="font-medium text-primary hover:underline"
              >
                show all months
              </button>
            </>
          )}
        </p>
      )}
      {undeliveredProps.undeliveredError && (
        <p className="mt-2 text-label text-status-warning-text">
          Could not check for invoice emails that may not have arrived:{" "}
          {undeliveredProps.undeliveredError}
        </p>
      )}

      {!loadError && (hiddenCount > 0 || showAll) && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mt-2 text-label font-medium text-primary hover:underline"
        >
          {showAll ? "Show fewer" : `Show all ${rows.length} months`}
        </button>
      )}
    </div>
  );
}

const STATE_LABEL: Record<BillingMonthRow["state"], string> = {
  closed: "Closed",
  open: "Open",
  not_billed: "Not billed yet",
  not_run: "Not run yet",
  package_funded: "Nothing to bill",
};

function MonthRow({
  row,
  isExpanded,
  onToggle,
  note,
  onSelectMonth,
  onOpenUnclaimed,
  onOpenBlocked,
  undelivered,
  resendingInvoice,
  resendInvoiceError,
  onResendInvoice,
}: {
  row: BillingMonthRow;
  isExpanded: boolean;
  onToggle: () => void;
  note: string | null;
  onSelectMonth: (month: string) => void;
  onOpenUnclaimed: (row: BillingMonthRow) => void;
  onOpenBlocked: (row: BillingMonthRow) => void;
  undelivered: UndeliveredEmail[];
  resendingInvoice: Set<string>;
  resendInvoiceError: Record<string, string>;
  onResendInvoice: (invoiceId: string) => void;
}) {
  const [showUndelivered, setShowUndelivered] = useState(false);
  const latest = row.recentRuns[0] ?? null;
  const unclaimedCount = latest?.unclaimed_students?.length ?? 0;
  const blockedCount = latest?.blocking?.length ?? 0;

  return (
    <li data-testid={`billing-month-${row.month}`} data-state={row.state} className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onSelectMonth(row.month)}
          title="Set the Generate month to this month"
          className="w-20 text-left text-body font-semibold text-ink hover:text-primary"
        >
          {monthLabel(row.month)}
        </button>
        <StatusBadge status={STATE_LABEL[row.state]} tone={monthTone(row)} />

        <span className="text-label text-ink-secondary">
          {row.state === "closed" && row.period
            ? `Closed on ${formatSgStamp(row.period.completed_at, {
                day: "numeric",
                month: "short",
              })}`
            : row.reason}
        </span>

        {row.state === "open" && latest && (
          <span className="text-label text-ink-muted">
            as of last run, {formatRunStamp(latest.ran_at)}
          </span>
        )}

        <span className="ml-auto flex items-center gap-2">
          {undelivered.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowUndelivered(!showUndelivered)}
              aria-expanded={showUndelivered}
            >
              {mayNotHaveArrivedLabel(undelivered.length)}
            </Button>
          )}
          {row.state === "open" && blockedCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => onOpenBlocked(row)}>
              Unmarked ({blockedCount})
            </Button>
          )}
          {row.state === "open" && unclaimedCount > 0 && !note && (
            <Button size="sm" variant="outline" onClick={() => onOpenUnclaimed(row)}>
              Unclaimed ({unclaimedCount})
            </Button>
          )}
          {row.recentRuns.length > 0 && (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={isExpanded}
              className="flex items-center text-label text-ink-muted hover:text-ink"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              {row.recentRuns.length} run{row.recentRuns.length === 1 ? "" : "s"}
            </button>
          )}
        </span>
      </div>

      {note && <p className="mt-1 text-label text-status-warning-text">{note}</p>}

      {showUndelivered && undelivered.length > 0 && (
        <div
          data-testid={`undelivered-${row.month}`}
          className="mt-2 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2"
        >
          <p className="mb-1.5 text-label text-status-warning-text">
            These emails were being sent more than a day ago and never confirmed.
            They may have arrived. Resend only if the parent says they did not get it.
          </p>
          <ul className="space-y-1.5">
            {undelivered.map((u) => (
              <li key={u.invoiceId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
                <span className="font-medium text-ink">{u.parentName}</span>
                <span className="font-mono text-ink-muted">{u.reference ?? "—"}</span>
                <span className="text-ink-muted">
                  sending since{" "}
                  {formatSgStamp(u.claimedAt, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onResendInvoice(u.invoiceId)}
                  disabled={resendingInvoice.has(u.invoiceId)}
                >
                  {resendingInvoice.has(u.invoiceId) ? "Sending…" : "Resend"}
                </Button>
                {resendInvoiceError[u.invoiceId] && (
                  <span className="basis-full text-status-danger-text">{resendInvoiceError[u.invoiceId]}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {isExpanded && (
        <ul className="mt-2 space-y-1 rounded-card bg-ground px-3 py-2">
          {row.recentRuns.map((r) => (
            <RunLine key={r.id} run={r} />
          ))}
        </ul>
      )}
    </li>
  );
}

function RunLine({ run }: { run: BillingRun }) {
  const who = run.ran_by_name ?? (run.mode === "auto" ? "Automatic" : "—");
  return (
    <li className="text-label text-ink-secondary">
      <span className="font-medium text-ink">{formatRunStamp(run.ran_at)}</span>
      {" · "}
      {who}
      {" · "}
      {run.invoices_created} created
      {" · "}
      {run.status === "error" ? (
        <span className="text-status-danger-text">failed: {run.error}</span>
      ) : run.status === WRITE_FAILED ? (
        <span className="text-status-danger-text">{reasonFor(run)}</span>
      ) : run.sealed ? (
        <span className="text-status-success-text">closed the month</span>
      ) : (
        run.status
      )}
    </li>
  );
}
