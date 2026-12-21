import { TableFilters } from "@/components/TableFilters";
import type { QueueColumn } from "../types";
import type { useUnassigned } from "../domain/useUnassigned";

const columns = [
  { key: "full_name", label: "Student" },
  { key: "parent_name", label: "Parent" },
  { key: "payment", label: "Payment" },
] satisfies { key: QueueColumn; label: string }[];

export function UnassignedToolbar({ model }: { model: ReturnType<typeof useUnassigned> }) {
  const { list, canSeePayment, filterRevision } = model;
  const { query } = list;
  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <input
        type="text"
        aria-label="Search by student or parent name"
        placeholder="Search by student or parent name..."
        value={query.search}
        onChange={e => list.change({ search: e.target.value })}
        className="w-full max-w-sm rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <TableFilters<QueueColumn>
        key={filterRevision}
        columns={canSeePayment ? columns : columns.filter(column => column.key !== "payment")}
        filters={query.filters}
        loadChoices={list.loadChoices}
        onChange={list.setFilters}
        onClear={() => list.change({
          search: "", filters: {}, sort: list.error ? { key: "full_name", dir: "asc" } : query.sort,
        })}
        narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0 ||
          (!!list.error && query.sort.key === "payment")}
      />
    </div>
  );
}
