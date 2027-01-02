import { ListCount } from "@/components/ListCount";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { TableFilters } from "@/components/TableFilters";
import type { FamilyColumn } from "../types";
import type { useParents } from "../domain/useParents";

const columns = [
  { key: "full_name", label: "Parent" }, { key: "email", label: "Email" },
  { key: "phone", label: "Phone" }, { key: "is_active", label: "Status" },
  { key: "payment", label: "Payment" }, { key: "children", label: "Children here" },
] satisfies { key: FamilyColumn; label: string }[];

export function ParentsToolbar({ model, end }: { model: ReturnType<typeof useParents>; end?: React.ReactNode }) {
  const { list, showInactive, narrowed, canSeePayment, toggleInactive, clearAll } = model;
  const { query } = list;
  return (
    <Toolbar end={end}>
        <SearchBox label="Search parent or email" value={query.search} onChange={(search) => list.change({ search })} />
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
        <ListCount noun={showInactive ? "families" : "active families"}
          total={list.pending ? undefined : list.page?.scopeTotal} shown={list.page?.total} narrowed={narrowed} />
    </Toolbar>
  );
}
