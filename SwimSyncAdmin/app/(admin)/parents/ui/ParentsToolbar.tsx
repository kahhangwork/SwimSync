import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import type { FamilyColumn } from "../types";
import type { useParents } from "../domain/useParents";

const columns = [
  { key: "full_name", label: "Parent" }, { key: "email", label: "Email" },
  { key: "phone", label: "Phone" }, { key: "is_active", label: "Status" },
  { key: "payment", label: "Payment" }, { key: "children", label: "Children here" },
] satisfies { key: FamilyColumn; label: string }[];

export function ParentsToolbar({ model }: { model: ReturnType<typeof useParents> }) {
  const { list, showInactive, canSeePayment, toggleInactive, clearAll } = model;
  const { query } = list;
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          aria-label="Search by parent name or email"
          placeholder="Search by parent name or email..."
          value={query.search}
          onChange={(e) => list.change({ search: e.target.value })}
          className="rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary w-72"
        />
        <label className="flex items-center gap-2 text-body text-ink-secondary">
          <input type="checkbox" checked={showInactive} onChange={toggleInactive} />
          Include inactive
        </label>
        <TableFilters<FamilyColumn>
          key={model.filterRevision}
          columns={canSeePayment ? columns : columns.filter(column => column.key !== "payment")}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={clearAll}
          narrowed={narrowed || !showInactive || (!!list.error && query.sort.key === "payment")}
        />
      </div>
      <div className="mb-2 min-h-5">
        <ListCount noun={showInactive ? "families" : "active families"}
          total={list.pending ? undefined : list.page?.scopeTotal} shown={list.page?.total} narrowed={narrowed} />
      </div>
    </>
  );
}
