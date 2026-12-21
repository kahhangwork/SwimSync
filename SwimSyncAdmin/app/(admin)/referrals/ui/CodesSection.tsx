import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { CODE_STATUS } from "../constants";
import type { Membership } from "../types";

type Column = "name" | "code" | "status";
const identity = (m: Membership) => m.membership_id;
const status = (m: Membership) => m.disabled_at ? CODE_STATUS.disabled : CODE_STATUS.active;
const columns: LocalColumn<Membership, Column>[] = [
  { key: "name", label: "Family", text: m => m.name, value: identity },
  { key: "code", label: "Code", text: m => m.code },
  { key: "status", label: "Status", text: status },
];

export function CodesSection({
  memberships,
  busy,
  onToggle,
}: {
  memberships: Membership[];
  busy: boolean;
  onToggle: (m: Membership) => void;
}) {
  const table = useLocalTable(memberships, columns, identity, { key: "name", dir: "asc" });
  return (
    <section className="mb-8">
      <h2 className="text-headline font-semibold text-ink mb-2">Family referral codes</h2>
      <p className="text-body text-ink-muted mb-2">
        A leaked code cannot be rotated — disable it to shut it off.
      </p>
      {memberships.length === 0 ? (
        <p className="text-body text-ink-muted">No families yet.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              aria-label="Search codes"
              placeholder="Search codes…"
              value={table.search}
              onChange={e => table.onSearch(e.target.value)}
              className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <TableFilters {...table.filterProps} />
          </div>
          <Table>
            <Thead>
              {columns.map(column => (
                <Th key={column.key} sort={table.sort} sortKey={column.key}>{column.label}</Th>
              ))}
              <Th>{""}</Th>
            </Thead>
            <Tbody>
              {!table.total && <Tr><Td colSpan={4} className="text-ink-muted">No matching families.</Td></Tr>}
              {table.visible.map((m) => (
                <Tr key={m.membership_id}>
                  <Td className="font-medium text-ink">{m.name}</Td>
                  <Td>{m.code ?? "—"}</Td>
                  <Td><StatusBadge status={status(m)} /></Td>
                  <Td>
                    <Button variant="outline" size="sm" onClick={() => onToggle(m)} disabled={busy}>
                      {m.disabled_at ? "Enable" : "Disable"}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
          <TablePager {...table.pager} />
        </>
      )}
    </section>
  );
}
