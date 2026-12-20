import { Download } from "lucide-react";
import { Button } from "@/components/Button";
import { TableFilters } from "@/components/TableFilters";
import type { TableChoice } from "@/lib/tableQuery";
import { STATUS_FILTERS, STATUS_LABELS } from "../constants";
import type { AttendanceColumn, AttendanceQuery } from "../types";

const columns = [
  { key: "student_name", label: "Student" },
  { key: "class_title", label: "Class" },
  { key: "coach_name", label: "Coach" },
  { key: "session_date", label: "Date" },
  { key: "status", label: "Status" },
] satisfies { key: AttendanceColumn; label: string }[];

const inputClass =
  "rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary";

type Props = {
  query: AttendanceQuery;
  change: (patch: Partial<Omit<AttendanceQuery, "offset">>) => void;
  loadChoices: (column: AttendanceColumn) => Promise<TableChoice[]>;
  exportDisabled: boolean;
  onClear: () => void;
  onExport: () => void;
};

export function AttendanceFilters({ query, change, loadChoices, onClear, onExport, exportDisabled }: Props) {
  const { search, searchField, filters } = query;
  const from = filters.from?.[0] ?? "";
  const to = filters.to?.[0] ?? "";
  const statuses = filters.status ?? [];
  const status = statuses.length === 0 ? "All" : statuses.length === 1 ? statuses[0] ?? "" : "";

  function shortcut(key: "from" | "to" | "status", value: string) {
    const next = { ...filters };
    if (value && value !== "All") next[key] = [value];
    else delete next[key];
    change({ filters: next });
  }

  return (
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <div className="flex overflow-hidden rounded-control border border-border-strong bg-surface focus-within:ring-2 focus-within:ring-primary">
        <select
          aria-label="Search by"
          value={searchField}
          onChange={e => change({ searchField: e.target.value as AttendanceQuery["searchField"] })}
          className="border-r border-border-strong bg-ground px-2 py-2.5 text-body text-ink-secondary focus:outline-none"
        >
          <option value="student">Student</option>
          <option value="class">Class</option>
          <option value="coach">Coach</option>
        </select>
        <input
          type="text"
          placeholder={`Search by ${searchField}...`}
          value={search}
          onChange={e => change({ search: e.target.value })}
          className="w-52 px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none"
        />
      </div>
      <select aria-label="Status" value={status} onChange={e => shortcut("status", e.target.value)} className={inputClass}>
        {!status && <option value="" disabled>{statuses.length} statuses</option>}
        {STATUS_FILTERS.map(s => (
          <option key={s} value={s}>{s === "All" ? "All Statuses" : STATUS_LABELS[s] ?? s}</option>
        ))}
      </select>
      <label className="flex flex-col gap-1 text-label font-medium text-ink-muted">
        From
        <input type="date" value={from} max={to || undefined}
          onChange={e => shortcut("from", e.target.value)} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-label font-medium text-ink-muted">
        To
        <input type="date" value={to} min={from || undefined}
          onChange={e => shortcut("to", e.target.value)} className={inputClass} />
      </label>
      <TableFilters<AttendanceColumn> columns={columns} filters={filters} loadChoices={loadChoices}
        narrowed={!!(search.trim() || from || to)} onClear={onClear}
        onChange={next => change({ filters: next })} />
      <div className="ml-auto">
        <Button variant="outline" disabled={exportDisabled} onClick={onExport}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>
    </div>
  );
}
