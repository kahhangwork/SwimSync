import { useMemo } from "react";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import type { Category } from "../types";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import type { TrialsState } from "../domain/useTrials";

type Row = Category & { label: string };
const identity = (c: Row) => c.id;
const price = (c: Row) => c.rate === null ? "Not set — uses the class price" : `S$${c.rate.toFixed(2)}`;
const columns: LocalColumn<Row, "name" | "rate">[] = [
  { key: "name", label: "Class type", text: c => c.label, value: identity, sort: c => c.name },
  { key: "rate", label: "Trial price now", text: price, sort: c => c.rate },
];

export function TrialPricesSection({ t }: { t: TrialsState }) {
  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of t.categories) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    return t.categories.map(c => ({ ...c, label: counts.get(c.name) === 1 ? c.name : `${c.name} · ${c.id}` }));
  }, [t.categories]);
  const table = useLocalTable(rows, columns, identity, { key: "name", dir: "asc" });
  const visibleIds = new Set(table.visible.map(identity));
  const hidden = rows.some(c => t.rateDraft[c.id]?.trim() && !visibleIds.has(c.id));
  const busy = t.rateBusy !== null;

  return (
    <>
      <h2 className="mt-8 mb-2 text-body font-semibold text-ink-secondary">
        Trial prices
      </h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search trial prices"
          placeholder="Search trial prices…"
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      {hidden && (
        <p role="status" className="mb-2 text-label text-ink-muted">
          Some unsaved prices are hidden. Return to each class type to save its price.
        </p>
      )}
      <Table>
        <Thead>
          <Th sort={table.sort} sortKey="name">Class type</Th>
          <Th sort={table.sort} sortKey="rate">Trial price now</Th>
          <Th>Change it</Th>
        </Thead>
        <Tbody>
          {!table.total && (
            <Tr><Td colSpan={3} className="text-ink-muted">{table.narrowed ? "No matching class types." : "No class types."}</Td></Tr>
          )}
          {table.visible.map((c) => (
            <Tr key={c.id}>
              <Td className="font-medium text-ink">{c.label}</Td>
              <Td className={c.rate === null ? "text-status-warning-text" : "text-ink-secondary"}>
                {price(c)}
              </Td>
              <Td>
                <div className="flex items-center gap-2">
                  <span className="text-ink-muted">S$</span>
                  <input
                    disabled={busy}
                    value={t.rateDraft[c.id] ?? ""}
                    onChange={e => {
                      const value = e.target.value;
                      t.setRateDraft(previous => ({ ...previous, [c.id]: value }));
                    }}
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`New trial price for ${c.label}`}
                    className="w-20 rounded-control border border-border-strong px-2 py-1 text-body"
                  />
                  <Button
                    variant="outline"
                    disabled={busy || !Number.isFinite(Number(t.rateDraft[c.id])) || Number(t.rateDraft[c.id]) <= 0}
                    onClick={() => t.handleSaveRate(c.id)}
                  >
                    Save
                  </Button>
                </div>
              </Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
      {t.rateError && (
        <p className="mt-2 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
          {t.rateError}
        </p>
      )}
    </>
  );
}
