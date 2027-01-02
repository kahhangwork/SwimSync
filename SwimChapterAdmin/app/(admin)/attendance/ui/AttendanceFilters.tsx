import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/Button";
import { TableFilters } from "@/components/TableFilters";
import { SearchBy } from "@/components/ui/SearchBy";
import { Toolbar } from "@/components/ui/Toolbar";
import { monthBounds, todayInSg } from "@/lib/lessonDates";
import type { TableChoice } from "@/lib/tableQuery";
import { monthName, monthOf, recentMonths } from "../domain/attendanceMonths";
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
  "h-9 rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary";

type Props = {
  query: AttendanceQuery;
  change: (patch: Partial<Omit<AttendanceQuery, "offset">>) => void;
  loadChoices: (column: AttendanceColumn) => Promise<TableChoice[]>;
  exportDisabled: boolean;
  onClear: () => void;
  onExport: () => void;
  count?: React.ReactNode;
};

const CUSTOM = "custom";

export function AttendanceFilters({ query, change, loadChoices, onClear, onExport, exportDisabled, count }: Props) {
  const { search, searchField, filters } = query;
  const from = filters.from?.[0] ?? "";
  const to = filters.to?.[0] ?? "";
  const statuses = filters.status ?? [];
  const status = statuses.length === 0 ? "All" : statuses.length === 1 ? statuses[0] ?? "" : "";
  const [customOpen, setCustomOpen] = useState(false);
  const chosen = monthOf(from, to);
  const custom = customOpen || chosen === null;
  const months = recentMonths(todayInSg());

  function shortcut(key: "from" | "to" | "status", value: string) {
    const next = { ...filters };
    if (value && value !== "All") next[key] = [value];
    else delete next[key];
    change({ filters: next });
  }

  function pickMonth(value: string) {
    setCustomOpen(value === CUSTOM);
    if (value === CUSTOM) return;
    const { from: _from, to: _to, ...rest } = filters;
    const { start, end } = monthBounds(value);
    change({ filters: value ? { ...rest, from: [start], to: [end] } : rest });
  }

  function clear() {
    setCustomOpen(false);
    onClear();
  }

  return (
    <Toolbar
      end={
        <Button variant="outline" disabled={exportDisabled} onClick={onExport}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      }
    >
      <SearchBy
        value={searchField}
        options={[["student", "Student"], ["class", "Class"], ["coach", "Coach"]]}
        onField={field => change({ searchField: field })}
        placeholder={`Search by ${searchField}...`}
        search={search}
        onSearch={value => change({ search: value })}
      />
      <select aria-label="Month" value={custom ? CUSTOM : chosen ?? ""} onChange={e => pickMonth(e.target.value)} className={inputClass}>
        <option value="">All dates</option>
        {chosen && !months.includes(chosen) && <option value={chosen}>{monthName(chosen)}</option>}
        {months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}
        <option value={CUSTOM}>Choose dates</option>
      </select>
      {custom && (
        <>
          <label className="inline-flex items-center gap-2 text-body text-ink-secondary">
            From
            <input type="date" value={from} max={to || undefined}
              onChange={e => shortcut("from", e.target.value)} className={inputClass} />
          </label>
          <label className="inline-flex items-center gap-2 text-body text-ink-secondary">
            To
            <input type="date" value={to} min={from || undefined}
              onChange={e => shortcut("to", e.target.value)} className={inputClass} />
          </label>
        </>
      )}
      <select aria-label="Status" value={status} onChange={e => shortcut("status", e.target.value)} className={inputClass}>
        {!status && <option value="" disabled>{statuses.length} statuses</option>}
        {STATUS_FILTERS.map(s => (
          <option key={s} value={s}>{s === "All" ? "All Statuses" : STATUS_LABELS[s] ?? s}</option>
        ))}
      </select>
      <TableFilters<AttendanceColumn> columns={columns} filters={filters} loadChoices={loadChoices}
        narrowed={!!(search.trim() || from || to)} onClear={clear}
        onChange={next => change({ filters: next })} />
      {count}
    </Toolbar>
  );
}
