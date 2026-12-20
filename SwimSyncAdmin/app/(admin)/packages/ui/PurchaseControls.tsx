import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { usePurchaseTable } from "../domain/usePurchaseTable";
import type { PurchaseColumn, PurchasePanel } from "../types";

const common = [
  { key: "parent_name", label: "Parent" }, { key: "children", label: "Student" },
  { key: "name", label: "Package" }, { key: "reference_number", label: "Reference" },
] as const;

const columns = {
  pending: [...common, { key: "total_value", label: "Price" }, { key: "requested_at", label: "Requested" }],
  held: [...common, { key: "remaining", label: "Remaining" }, { key: "start_date", label: "Starts" },
    { key: "expires_on", label: "Expires" }, { key: "status", label: "Status" }],
} satisfies Record<PurchasePanel, { key: PurchaseColumn; label: string }[]>;

type List = ReturnType<typeof usePurchaseTable>;

export function PurchaseControls({ panel, list }: { panel: PurchasePanel; list: List }) {
  const { query, showSuperseded } = list;
  const page = list.pending ? undefined : list.page;
  const narrowed = !!query.search || Object.keys(query.filters).length > 0;
  const superseded = showSuperseded ? page?.summary?.superseded ?? 0 : 0;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input type="search" aria-label={panel === "held" ? "Search held packages" : "Search pending packages"}
          placeholder={panel === "held" ? "Search parent, package or ref…" : "Search requests…"}
          value={query.search} onChange={event => list.change({ search: event.target.value })}
          className="h-9 w-64 rounded-control border border-border-strong bg-surface px-3 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary" />
        <TableFilters<PurchaseColumn> columns={columns[panel]} filters={query.filters}
          loadChoices={list.loadChoices} narrowed={narrowed || showSuperseded}
          onChange={list.setFilters} onClear={list.clearAll} />
      </div>
      <div className="mb-2 min-h-5">
        <ListCount noun={panel === "held" ? "held packages" : showSuperseded ? "requests and superseded offers" : "pending requests"}
          total={page && page.scopeTotal + superseded} shown={page?.total} narrowed={narrowed} />
      </div>
    </>
  );
}

export function PurchasePager({ list }: { list: List }) {
  return <TablePager offset={list.query.offset} limit={list.query.limit} total={list.total}
    disabled={list.pending} pending={list.pending} onOffset={list.setOffset} />;
}
