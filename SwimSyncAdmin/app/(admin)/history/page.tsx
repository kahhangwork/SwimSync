"use client";

import { PageHeader } from "@/components/PageHeader";
import { ROW_LIMIT } from "./constants";
import { useHistory } from "./domain/useHistory";
import { HistoryFilters } from "./ui/HistoryFilters";
import { HistoryTable } from "./ui/HistoryTable";

export default function HistoryPage() {
  const h = useHistory();

  return (
    <div>
      <PageHeader title="Change History" help={{ about: "change history", text: "This includes edits to attendance, students and classes. Some system fixes and removed admins’ actions may be missing." }} />

      <p className="mb-4 max-w-2xl text-label text-ink-muted">
        This is not a complete legal audit. Gaps do not prove that nothing happened.
      </p>

      <HistoryFilters
        entityFilter={h.entityFilter}
        setEntityFilter={h.setEntityFilter}
        dateFrom={h.dateFrom}
        setDateFrom={h.setDateFrom}
        dateTo={h.dateTo}
        setDateTo={h.setDateTo}
        anyFilter={h.anyFilter}
        clearFilters={h.clearFilters}
      />

      {h.loadError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the history: {h.loadError}. The list below is incomplete —
          do not read it as the full trail.
        </div>
      )}

      {!h.loading && !h.loadError && h.rows.length === ROW_LIMIT && (
        <p className="mb-3 text-body text-status-warning-text">
          Showing the {ROW_LIMIT} most recent changes. Narrow the date range or
          type to see earlier ones.
        </p>
      )}

      <HistoryTable
        rows={h.rows}
        loading={h.loading}
        anyFilter={h.anyFilter}
      />
    </div>
  );
}
