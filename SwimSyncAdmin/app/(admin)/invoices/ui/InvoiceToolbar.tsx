"use client";

import Link from "next/link";
import { Download, MessageCircle } from "lucide-react";
import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { SearchBy } from "@/components/ui/SearchBy";
import { Segmented } from "@/components/ui/Segmented";
import { Toolbar } from "@/components/ui/Toolbar";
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
  total,
  shown,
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
  total: number | undefined;
  shown: number | undefined;
}) {
  const narrowed = !!search.trim() || statusFilter !== "All";
  return (
    <>
      <Toolbar className="mb-3">
        <SearchBy
          value={searchField}
          options={[["parent", "Parent"], ["student", "Student"]]}
          onField={setSearchField}
          placeholder={`Search ${searchField} name…`}
          search={search}
          onSearch={setSearch}
        />
        <Segmented label="Status" value={statusFilter} options={STATUS_FILTERS.map((f) => ({ value: f, label: f }))} onChange={setStatusFilter} />
        <TableFilters
          columns={columns}
          filters={filters}
          loadChoices={loadChoices}
          onChange={setFilters}
          onClear={clearAll}
          narrowed={narrowed}
        />
      </Toolbar>
      <Toolbar
        end={
          <>
            <Link href="/credit-notes" className="inline-flex h-9 items-center rounded-control border border-border-strong bg-surface px-4 text-body font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              Credit notes
            </Link>
            <Button variant="outline" disabled={exportDisabled} onClick={onExportCsv}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="outline" disabled={remindersDisabled} onClick={onOpenQueue}>
              <MessageCircle className="h-4 w-4" />
              WhatsApp reminders
            </Button>
          </>
        }
      >
        <ListCount noun="invoices" total={total} shown={shown} narrowed={narrowed || Object.keys(filters).length > 0} />
      </Toolbar>
      {exportNotice && (
        <div className="mb-4 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-body text-status-warning-text">
          {exportNotice}
        </div>
      )}
    </>
  );
}
