import { ListCount } from "@/components/ListCount";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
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
    <Toolbar>
      <SearchBox label="Search student or parent" value={query.search} onChange={(search) => list.change({ search })} />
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
      <ListCount
        noun="unassigned children"
        total={list.pending ? undefined : list.page?.scopeTotal}
        shown={list.page?.total}
        narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0}
      />
    </Toolbar>
  );
}
