"use client";

import { Download, MessageCircle } from "lucide-react";
import { Button } from "@/components/Button";
import { TableFilters } from "@/components/TableFilters";
import type { TableChoice } from "@/lib/tableQuery";
import { STATUS_FILTERS } from "../constants";
import type { InvoiceColumn, InvoiceQuery, SearchField } from "../types";

const columns = [
  { key: "parent_name", label: "Parent" }, { key: "student_names", label: "Student" },
  { key: "billing_month", label: "Month" }, { key: "gross_amount", label: "Gross" },
  { key: "package_applied", label: "Package" }, { key: "credit_applied", label: "Credit" },
  { key: "net_amount", label: "Net" }, { key: "due_date", label: "Due" },
  { key: "status", label: "Status" },
] satisfies { key: InvoiceColumn; label: string }[];

export function InvoiceToolbar({
  searchField,
  setSearchField,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  filters,
  setFilters,
  loadChoices,
  clearAll,
  exportDisabled,
  remindersDisabled,
  onExportCsv,
  onOpenQueue,
  exportNotice,
}: {
  searchField: SearchField;
  setSearchField: (f: SearchField) => void;
  search: string;
  setSearch: (s: string) => void;
  statusFilter: string;
  setStatusFilter: (s: string) => void;
  filters: InvoiceQuery["filters"];
  setFilters: (filters: InvoiceQuery["filters"]) => void;
  loadChoices: (column: InvoiceColumn) => Promise<TableChoice[]>;
  clearAll: () => void;
  exportDisabled: boolean;
  remindersDisabled: boolean;
  onExportCsv: () => void;
  onOpenQueue: () => void;
  exportNotice: string | null;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex overflow-hidden rounded-control border border-border-strong bg-surface focus-within:ring-2 focus-within:ring-primary">
          <select
            value={searchField}
            onChange={(e) => setSearchField(e.target.value as SearchField)}
            className="border-r border-border-strong bg-ground px-2 py-2.5 text-body text-ink-secondary focus:outline-none"
            aria-label="Search by"
          >
            <option value="parent">Parent</option>
            <option value="student">Student</option>
          </select>
          <input
            type="text"
            placeholder={searchField === "student" ? "Search student name…" : "Search parent name…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-52 px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={statusFilter === f}
              onClick={() => setStatusFilter(f)}
              className={`rounded-control px-3 py-2 text-label font-semibold transition-colors ${
                statusFilter === f
                  ? "bg-selected text-ink border border-border-strong"
                  : "bg-surface border border-border text-ink-secondary hover:bg-ground"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <TableFilters
          columns={columns}
          filters={filters}
          loadChoices={loadChoices}
          onChange={setFilters}
          onClear={clearAll}
          narrowed={!!search.trim() || statusFilter !== "All"}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" disabled={exportDisabled} onClick={onExportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button variant="outline" disabled={remindersDisabled} onClick={onOpenQueue}>
            <MessageCircle className="h-4 w-4" />
            WhatsApp reminders
          </Button>
        </div>
      </div>
      {exportNotice && (
        <div className="mb-4 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-body text-status-warning-text">
          {exportNotice}
        </div>
      )}
    </>
  );
}
