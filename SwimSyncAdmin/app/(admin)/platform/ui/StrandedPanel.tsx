import { useMemo } from "react";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { formatSgDate, toSgDate } from "@/lib/lessonDates";
import type { StrandedParent } from "../types";

type Column = "full_name" | "email" | "joined_at";
const identity = (p: StrandedParent) => p.parent_id;
const registered = (p: StrandedParent) => formatSgDate(toSgDate(p.joined_at));
function joined(p: StrandedParent) {
  const fraction = p.joined_at.match(/\.(\d+)/)?.[1] ?? "";
  return Date.parse(p.joined_at) * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function StrandedPanel({ stranded }: { stranded: StrandedParent[] }) {
  const columns = useMemo<LocalColumn<StrandedParent, Column>[]>(() => {
    const counts = new Map<string | null, number>();
    for (const p of stranded) counts.set(p.full_name, (counts.get(p.full_name) ?? 0) + 1);
    return [
      { key: "full_name", label: "Parent", value: identity, sort: p => p.full_name,
        text: p => counts.get(p.full_name) === 1 ? p.full_name : `${p.full_name ?? "—"} · ${p.email || p.parent_id}` },
      { key: "email", label: "Email", text: p => p.email },
      { key: "joined_at", label: "Registered", sort: joined, value: p => toSgDate(p.joined_at),
        text: p => formatSgDate(toSgDate(p.joined_at), { day: "numeric", month: "short", year: "numeric" }),
        search: (p, term) => registered(p).toLowerCase().includes(term) || toSgDate(p.joined_at).includes(term) },
    ];
  }, [stranded]);
  const table = useLocalTable(stranded, columns, identity, { key: "joined_at", dir: "desc" });
  return (
    <div data-platform-card className="mb-8 rounded-card border border-status-warning-border bg-status-warning-bg p-4">
      <h2 className="mb-3 text-body font-semibold text-ink">
        Signed up but not in any business ({stranded.length})
      </h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search stranded parents"
          placeholder="Search stranded parents…"
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      <Table>
        <Thead>
          {columns.map(c => (
            <Th key={c.key} sort={table.sort} sortKey={c.key} firstDir={c.key === "joined_at" ? "desc" : "asc"}>
              {c.label}
            </Th>
          ))}
        </Thead>
        <Tbody>
          {!table.total && <Tr><Td colSpan={3}>No matching parents.</Td></Tr>}
          {table.visible.map(p => (
            <Tr key={p.parent_id}>
              <Td className="font-medium text-ink">{p.full_name ?? "—"}</Td>
              <Td>{p.email ?? "—"}</Td>
              <Td>{registered(p)}</Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
    </div>
  );
}
