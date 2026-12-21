import { useMemo } from "react";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import type { CoachRow, Rate } from "../types";
import { rateFromLabel } from "../domain/wageRows";

type Column = "name" | "rate" | "effective_from" | "shadowRate";
type Row = CoachRow & { label: string };
const identity = (row: Row) => row.id;
const terms = (r: Rate) => `S$${r.amount.toFixed(2)} per ${r.unit_minutes} min`;
const columns: LocalColumn<Row, Column>[] = [
  { key: "name", label: "Coach", text: c => c.label, value: identity, sort: c => c.name },
  { key: "rate", label: "Current rate", text: c => c.rate ? terms(c.rate) : "Not on payroll", sort: c => c.rate?.amount },
  { key: "effective_from", label: "In effect from", text: c => c.rate ? rateFromLabel(c.rate.effective_from) : null,
    sort: c => c.rate?.effective_from },
  { key: "shadowRate", label: "Shadow rate", text: c => c.shadowRate && terms(c.shadowRate), sort: c => c.shadowRate?.amount },
];

export function RatesCard({
  coaches,
  rateFor,
  setRateFor,
  rateRole,
  setRateRole,
  rateAmount,
  setRateAmount,
  rateUnit,
  setRateUnit,
  rateFrom,
  setRateFrom,
  busy,
  handleSaveRate,
}: {
  coaches: CoachRow[];
  rateFor: string | null;
  setRateFor: (id: string | null) => void;
  rateRole: "main" | "shadow";
  setRateRole: (r: "main" | "shadow") => void;
  rateAmount: string;
  setRateAmount: (v: string) => void;
  rateUnit: string;
  setRateUnit: (v: string) => void;
  rateFrom: string;
  setRateFrom: (v: string) => void;
  busy: boolean;
  handleSaveRate: (coachId: string) => void;
}) {
  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of coaches) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    return coaches.map(c => ({ ...c, label: counts.get(c.name) === 1 ? c.name : `${c.name} · ${c.id}` }));
  }, [coaches]);
  const table = useLocalTable(rows, columns, identity, { key: "name", dir: "asc" });
  const { sort: rateSort, visible } = table;
  const hidden = rateFor && !visible.some(c => c.id === rateFor);
  return (
    <div className="mb-6 rounded-card border border-border bg-surface p-4">
      <h2 className="mb-3 text-headline font-semibold text-ink">Rates</h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search rates"
          placeholder="Search rates…"
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      {hidden && (
        <div role="status" className="mb-3 text-body text-ink-muted">
          Editing {rows.find(c => c.id === rateFor)?.label ?? "a coach"} outside this view. Return to that row to save.{" "}
          <button type="button" disabled={busy} onClick={() => setRateFor(null)} className="text-primary underline">
            Discard draft
          </button>
        </div>
      )}
      <Table>
        <Thead>
          <Th sort={rateSort} sortKey="name">Coach</Th>
          <Th sort={rateSort} sortKey="rate" firstDir="desc">Current rate</Th>
          <Th sort={rateSort} sortKey="effective_from">In effect from</Th>
          <Th sort={rateSort} sortKey="shadowRate" firstDir="desc">Shadow rate</Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {!visible.length && (
            <Tr><Td colSpan={5} className="text-ink-muted">{table.narrowed ? "No matching coaches." : "No coaches."}</Td></Tr>
          )}
          {visible.map((c) => (
            <Tr key={c.id}>
              <Td className="font-medium text-ink break-words">{c.label}</Td>
              <Td>
                {c.rate
                  ? terms(c.rate)
                  : "Not on payroll"}
              </Td>
              <Td>{rateFromLabel(c.rate?.effective_from)}</Td>
              <Td>
                {c.shadowRate ? (
                  <span className="text-ink">
                    {terms(c.shadowRate)}
                  </span>
                ) : (
                  <span className="text-body text-ink-muted">—</span>
                )}
              </Td>
              <Td>
                {rateFor === c.id ? (
                  <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-center gap-2">
                    <select
                      value={rateRole}
                      onChange={(e) => {
                        const next = e.target.value as "main" | "shadow";
                        setRateRole(next);
                        const r = next === "shadow" ? c.shadowRate : c.rate;
                        setRateAmount(r ? String(r.amount) : "");
                        setRateUnit(String(r?.unit_minutes ?? 60));
                      }}
                      className="rounded-control border border-border-strong px-2 py-1 text-body"
                    >
                      <option value="main">Teaching rate</option>
                      <option value="shadow">Shadow rate</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="30.00"
                      value={rateAmount}
                      onChange={(e) => setRateAmount(e.target.value)}
                      className="w-24 rounded-control border border-border-strong px-2 py-1 text-body"
                    />
                    <span className="text-ink-muted">per</span>
                    <input
                      type="number"
                      value={rateUnit}
                      onChange={(e) => setRateUnit(e.target.value)}
                      className="w-16 rounded-control border border-border-strong px-2 py-1 text-body"
                    />
                    <span className="text-ink-muted">min, from</span>
                    <input
                      type="date"
                      value={rateFrom}
                      onChange={(e) => setRateFrom(e.target.value)}
                      className="rounded-control border border-border-strong px-2 py-1 text-body"
                    />
                    <button
                      onClick={() => handleSaveRate(c.id)}
                      disabled={busy}
                      className="rounded-control bg-primary px-3 py-1 text-body font-medium text-white disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => setRateFor(null)}
                      className="text-body text-ink-muted"
                    >
                      Cancel
                    </button>
                  </fieldset>
                ) : (
                  <button
                    disabled={busy || rateFor !== null}
                    onClick={() => {
                      setRateFor(c.id);
                      setRateRole("main");
                      setRateAmount(c.rate ? String(c.rate.amount) : "");
                      setRateUnit(String(c.rate?.unit_minutes ?? 60));
                      setRateFrom("");
                    }}
                    className="text-body font-medium text-primary underline"
                  >
                    {c.rate ? "Change rate" : "Set a rate"}
                  </button>
                )}
              </Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
    </div>
  );
}
