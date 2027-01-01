"use client";

import { formatSgDate } from "@/lib/lessonDates";
import { Button } from "@/components/Button";
import type { OrphanLine } from "../types";
import { formatBillingMonth } from "../domain/invoiceRows";

const CHECKING = "Checking for lessons recorded after billing…";

export function OrphanReport({
  orphans,
  read,
  loading,
  loadError,
  onRetry,
  orphanAmount,
  setOrphanAmount,
  orphanSettling,
  orphanError,
  onSettle,
}: {
  orphans: OrphanLine[];
  read: boolean;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  orphanAmount: Record<string, string>;
  setOrphanAmount: (fn: (prev: Record<string, string>) => Record<string, string>) => void;
  orphanSettling: string | null;
  orphanError: string | null;
  onSettle: (
    line: OrphanLine,
    kind: "paid_outside" | "written_off",
    amount: number | null
  ) => void;
}) {
  const problem = loadError && (
    <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-card border border-status-danger-border bg-status-danger-bg p-4 text-body text-status-danger-text">
      <span>
        Could not check for lessons recorded after billing: {loadError}
        {orphans.length > 0 && ". The list below may be out of date."}
      </span>
      <Button variant="outline" disabled={loading} onClick={onRetry} aria-label="Check again for lessons recorded after billing">
        {loading ? "Checking…" : "Try again"}
      </Button>
    </div>
  );

  if (orphans.length === 0) {
    if (problem) return problem;
    if (!loading && !read) return null;
    return (
      <p className="mb-5 text-body text-ink-secondary">
        {loading ? CHECKING : "No lessons recorded after billing need attention."}
      </p>
    );
  }

  return (
    <>
    {problem}
    <div
      data-testid="orphan-report"
      className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg p-4"
    >
      <p className="text-body font-semibold text-status-warning-text">
        Recorded after billing — nobody was billed for these lessons
      </p>
      <p className="mt-1 text-label text-status-warning-text">
        These lessons sit inside a month that was already billed and
        sealed, so no invoice can ever include them. They were recorded
        afterwards — usually a backdated enrolment, make-up, or an
        attendance correction. Record what happened to the money; each
        line stays here until you do.
      </p>

      {loading && !problem && <p className="mt-2 text-label text-status-warning-text">{CHECKING}</p>}

      <ul className="mt-3 space-y-3">
        {orphans.map((line) => {
          const key = `${line.student_id}:${line.billing_month}`;
          return (
            <li
              key={key}
              className="rounded-card border border-status-warning-border bg-surface px-3 py-2.5"
            >
              <p className="text-body font-semibold text-ink">
                {line.student_name ?? "Unnamed student"}
                <span className="ml-2 font-normal text-ink-muted">
                  {formatBillingMonth(line.billing_month)}
                </span>
              </p>
              <p className="mt-0.5 text-label text-ink-secondary">
                {line.lessons} billable lesson
                {line.lessons === 1 ? "" : "s"} ·{" "}
                {line.earliest_session_date === line.latest_session_date
                  ? formatSgDate(line.earliest_session_date)
                  : `${formatSgDate(line.earliest_session_date)} – ${formatSgDate(
                      line.latest_session_date
                    )}`}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 text-label text-ink-secondary">
                  S$
                  <input
                    disabled={loading}
                    value={orphanAmount[key] ?? ""}
                    onChange={(e) =>
                      setOrphanAmount((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Amount received for ${line.student_name ?? "student"}`}
                    className="w-20 rounded-control border border-border-strong px-2 py-1.5 text-label"
                  />
                </div>
                <Button
                  variant="outline"
                  disabled={
                    loading || orphanSettling === key || !(Number(orphanAmount[key]) > 0)
                  }
                  onClick={() =>
                    onSettle(line, "paid_outside", Number(orphanAmount[key]))
                  }
                >
                  Paid outside SwimChapter
                </Button>
                <Button
                  variant="outline"
                  disabled={loading || orphanSettling === key}
                  onClick={() => onSettle(line, "written_off", null)}
                >
                  Write off
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {orphanError && (
        <p className="mt-3 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          {orphanError}
        </p>
      )}
    </div>
    </>
  );
}
