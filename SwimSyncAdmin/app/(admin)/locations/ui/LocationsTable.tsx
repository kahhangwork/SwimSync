import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { ClippedText } from "@/components/ui/CellDetails";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { Location, LocationColumn } from "../types";
import type { useLocations } from "../domain/useLocations";

const columns = [
  { key: "sort_order", label: "Order" },
  { key: "name", label: "Location" },
  { key: "address", label: "Address" },
  { key: "notes", label: "Notes" },
  { key: "active_class_count", label: "Classes" },
] satisfies { key: LocationColumn; label: string }[];

type Props = {
  model: ReturnType<typeof useLocations>;
  openEdit: (l: Location) => void;
};

export function LocationsTable({ model, openEdit }: Props) {
  const { table, visible, setRemoving } = model;
  const { query, sort, pending, error } = table;
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          aria-label="Search locations"
          placeholder="Search locations..."
          value={query.search}
          onChange={event => table.change({ search: event.target.value })}
          className="rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary w-72"
        />
        <TableFilters<LocationColumn>
          columns={columns}
          filters={query.filters}
          loadChoices={table.loadChoices}
          onChange={table.setFilters}
          onClear={table.clearAll}
          narrowed={narrowed}
        />
      </div>
      {error !== null ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load locations. <Button variant="ghost" onClick={table.reload}>Retry</Button>
        </div>
      ) : pending ? (
        <p className="text-body text-ink-muted">Loading…</p>
      ) : !visible.length && narrowed ? (
        <p className="text-body text-ink-muted">No matching locations.</p>
      ) : visible.length === 0 ? (
        <div className="rounded-control border border-border bg-surface p-8 text-center">
          <p className="font-medium text-ink">No locations yet</p>
          <p className="mt-1 text-body text-ink-muted">
            Add the pools and centres you teach at. Every class is then set to one
            of them, and parents see where their child&rsquo;s class is held.
          </p>
        </div>
      ) : (
        <Table>
          <Thead>
            {columns.map(column => (
              <Th key={column.key} sort={sort} sortKey={column.key}>{column.label}</Th>
            ))}
            <Th>Actions</Th>
          </Thead>
          <Tbody>
            {visible.map((l) => (
              <Tr key={l.id}>
                <Td>{l.sort_order}</Td>
                <Td className="font-medium text-ink">
                  {l.name}
                </Td>
                <Td>
                  <ClippedText text={l.address} max={44} about={`address of ${l.name}`} />
                </Td>
                <Td>
                  <ClippedText text={l.notes} max={40} about={`notes for ${l.name}`} />
                </Td>
                <Td>
                  <span
                    title={
                      l.retired_class_count > 0
                        ? `${l.active_class_count} active. ${l.retired_class_count} retired class${
                            l.retired_class_count === 1 ? "" : "es"
                          } still here.`
                        : undefined
                    }
                  >
                    {l.active_class_count}
                  </span>
                </Td>
                <Td>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openEdit(l)}>
                      Edit
                    </Button>
                    <RowMenu>
                      <RowMenuItem destructive onClick={() => setRemoving(l)}>
                        Remove
                      </RowMenuItem>
                    </RowMenu>
                  </div>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}
      {error === null && (
        <TablePager offset={query.offset} limit={query.limit} total={table.total}
          pending={pending} disabled={pending} onOffset={table.setOffset} />
      )}
    </>
  );
}
