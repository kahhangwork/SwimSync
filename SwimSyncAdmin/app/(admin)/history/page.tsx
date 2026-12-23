"use client";

import { PageHeader } from "@/components/PageHeader";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { ListCount } from "@/components/ListCount";
import { Button } from "@/components/Button";
import type { HistoryColumn } from "./types";
import { useHistory } from "./domain/useHistory";
import { HistoryFilters } from "./ui/HistoryFilters";
import { HistoryTable } from "./ui/HistoryTable";

export default function HistoryPage() {
  const h = useHistory();
  const { query, page, error, pending, sort } = h.table;

  return (
    <div>
      <PageHeader title="Change history" help={{ about: "change history", text: "This includes edits to attendance, students and classes. Some system fixes and removed admins’ actions may be missing." }} />

      <p className="mb-4 max-w-2xl text-label text-ink-muted">
        This is not a complete legal audit. Gaps do not prove that nothing happened.
      </p>

      <Toolbar>
        <SearchBox label="Search history" title="Search a name, a change or a date like 2026-12-21" className="w-44"
          value={query.search} onChange={(search) => h.table.change({ search })} />
      <HistoryFilters
        entityFilter={h.entityFilter}
        setEntityFilter={h.setEntityFilter}
        dateFrom={h.dateFrom}
        setDateFrom={h.setDateFrom}
        dateTo={h.dateTo}
        setDateTo={h.setDateTo}
      />
        <TableFilters<HistoryColumn>
          columns={[
            { key: "created_at", label: "When" }, { key: "actor", label: "Who" },
            { key: "what", label: "What" }, { key: "change", label: "Change" },
          ]}
          filters={query.filters} loadChoices={h.table.loadChoices} onChange={h.table.setFilters}
          narrowed={h.anyFilter} onClear={h.clearFilters}
        />
        {!pending && error === null && page && (
          <ListCount noun="changes" total={page.scopeTotal} shown={page.total}
            narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0} />
        )}
      </Toolbar>
      {error !== null ? (
        <div role="alert" className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {h.invalidRange ? "Check the date range. Use four-digit years and choose an end date on or after the start date." : (
            <>Could not load the history. <Button variant="ghost" onClick={h.table.reload}>Retry</Button></>
          )}
        </div>
      ) : (
        <>
          <HistoryTable sort={sort} rows={h.rows} names={h.names} loading={pending} anyFilter={h.anyFilter} />
          <TablePager offset={query.offset} limit={query.limit} total={h.table.total}
            pending={pending} disabled={pending} onOffset={h.table.setOffset} />
        </>
      )}
    </div>
  );
}
