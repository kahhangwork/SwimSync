"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { Button as LinkButton } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Tag";
import { formatSgStamp } from "@/lib/lessonDates";
import {
  formatRunStamp,
  monthLabel,
  monthTone,
  reasonFor,
  UNPRICED,
  WRITE_FAILED,
  type BillingMonthRow,
  type BillingRun,
} from "@/lib/billingMonths";
import {
  groupByMonth,
  mayNotHaveArrivedLabel,
  type UndeliveredEmail,
} from "../domain/undeliveredEmails";
import { splitMonths } from "../domain/closeMonth";
import type { OrphanLine } from "../types";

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
  recordedLater,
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
  recordedLater: OrphanLine[];
} & UndeliveredProps) {
  if (!loaded) return null;
  const { shown, past } = splitMonths(rows, undeliveredProps.undelivered, recordedLater);
  const byMonth = groupByMonth(undeliveredProps.undelivered);
  const listed = new Set(rows.map((r) => r.month));
  const unlisted = undeliveredProps.undelivered.filter((u) => !listed.has(u.billingMonth)).length;
  const monthRow = (row: BillingMonthRow) => (
    <MonthRow
      key={row.month}
      row={row}
      isExpanded={expanded === row.month}
      onToggle={() => setExpanded(expanded === row.month ? null : row.month)}
      note={staleNote?.month === row.month ? staleNote.text : null}
      onSelectMonth={onSelectMonth}
      onOpenUnclaimed={onOpenUnclaimed}
      onOpenBlocked={onOpenBlocked}
      recordedLater={recordedLater.filter((o) => o.billing_month === row.month).reduce((sum, o) => sum + o.lessons, 0)}
      undelivered={byMonth.get(row.month) ?? []}
      resendingInvoice={undeliveredProps.resendingInvoice}
      resendInvoiceError={undeliveredProps.resendInvoiceError}
      onResendInvoice={undeliveredProps.onResendInvoice}
    />
  );

  return (
    <div data-testid="billing-months">
      {loadError ? (
        <p role="alert" className="border-b border-divider px-4 py-3 text-body text-status-danger-text">
          Could not load billing months: {loadError}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-divider">{shown.map(monthRow)}</ul>
          {past.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              aria-expanded={showAll}
              className={`flex w-full items-center gap-2 px-4 py-3 text-left text-body hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${shown.length > 0 ? "border-t border-divider" : ""}`}
            >
              {showAll ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <span className="font-semibold text-ink">Past months</span>{" "}
              <span className="text-ink-secondary">
                {shown.length > 0 ? `${past.length} more, all closed` : `${past.length} closed, latest ${monthLabel(past[0].month)}`}
              </span>
            </button>
          )}
          {showAll && past.length > 0 && <ul className="divide-y divide-divider border-t border-divider">{past.map(monthRow)}</ul>}
        </>
      )}

      {!loadError && unlisted > 0 && (
        <p className="border-t border-divider px-4 py-3 text-body text-status-warning-text">
          {mayNotHaveArrivedLabel(unlisted)} in months not shown
        </p>
      )}
      {undeliveredProps.undeliveredError && (
        <p className="border-t border-divider px-4 py-3 text-body text-status-warning-text">
          Could not check for invoice emails that may not have arrived:{" "}
          {undeliveredProps.undeliveredError}
        </p>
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
  recordedLater,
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
  recordedLater: number;
  undelivered: UndeliveredEmail[];
  resendingInvoice: Set<string>;
  resendInvoiceError: Record<string, string>;
  onResendInvoice: (invoiceId: string) => void;
}) {
  const [showUndelivered, setShowUndelivered] = useState(false);
  const latest = row.recentRuns[0] ?? null;
  const blockedCount = latest?.blocking?.length ?? 0;
  const unclaimedCount = blockedCount ? 0 : (latest?.unclaimed_students?.length ?? 0);

  return (
    <li data-testid={`billing-month-${row.month}`} data-state={row.state} className="px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onSelectMonth(row.month)}
          title="Show this month in the steps above"
          className="min-w-20 text-left text-body font-semibold text-ink hover:text-primary"
        >
          {monthLabel(row.month)}
        </button>
        <StatusBadge status={STATE_LABEL[row.state]} tone={monthTone(row)} />

        <span className="text-body text-ink-secondary">
          {row.state === "closed" && row.period
            ? `Closed on ${formatSgStamp(row.period.completed_at, {
                day: "numeric",
                month: "short",
              })}`
            : row.reason}
        </span>

        {row.state === "open" && latest && (
          <span className="text-body text-ink-muted">
            as of last run, {formatRunStamp(latest.ran_at)}
          </span>
        )}

        <span className="ml-auto flex items-center gap-2">
          {recordedLater > 0 && (
            <Tag tone="warning">{recordedLater} lesson{recordedLater === 1 ? "" : "s"} recorded after billing</Tag>
          )}
          {undelivered.length > 0 && (
            <>
              <Tag tone="warning">{mayNotHaveArrivedLabel(undelivered.length)}</Tag>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowUndelivered(!showUndelivered)}
                aria-expanded={showUndelivered}
                aria-label={`Review: ${mayNotHaveArrivedLabel(undelivered.length)}, ${monthLabel(row.month)}`}
              >
                Review
              </Button>
            </>
          )}
          {row.state === "open" && blockedCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => onOpenBlocked(row)}>
              Unmarked ({blockedCount})
            </Button>
          )}
          {unclaimedCount > 0 && !note && (
            <Button size="sm" variant="outline" onClick={() => onOpenUnclaimed(row)}>
              Unclaimed ({unclaimedCount})
            </Button>
          )}
          {row.recentRuns.length > 0 && (
            <LinkButton variant="link" size="row" onClick={onToggle} aria-expanded={isExpanded}>
              {row.recentRuns.length} run{row.recentRuns.length === 1 ? "" : "s"}
            </LinkButton>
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
      ) : run.status === WRITE_FAILED || run.status === UNPRICED ? (
        <span className="text-status-danger-text">{reasonFor(run)}</span>
      ) : run.sealed ? (
        <span className="text-status-success-text">closed the month</span>
      ) : (
        run.status
      )}
    </li>
  );
}
