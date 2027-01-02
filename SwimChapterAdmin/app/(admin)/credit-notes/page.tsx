"use client";

import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { usePermissions } from "@/components/PermissionsProvider";
import { Button } from "@/components/ui/Button";
import type { NoteColumn } from "./types";
import { useCreditNoteList } from "./domain/useCreditNoteList";
import { useResend } from "./domain/useResend";
import { useVoidNote } from "./domain/useVoidNote";
import { CreditNotesToolbar } from "./ui/CreditNotesToolbar";
import { CreditNotesTable } from "./ui/CreditNotesTable";

const columns = [
  { key: "reference_number", label: "Reference" }, { key: "student_name", label: "Student" },
  { key: "parent_name", label: "Parent" }, { key: "amount", label: "Amount" },
  { key: "reason", label: "Reason" }, { key: "linked_invoice_id", label: "Linked Invoice" },
  { key: "created_at", label: "Date" }, { key: "status", label: "Status" },
  { key: "email_state", label: "Parent notified" },
] satisfies { key: NoteColumn; label: string }[];

export default function CreditNotesPage() {
  const { perms, tenantId } = usePermissions();
  if (!tenantId || perms.levels.billing === "none") return null;
  return <Notes key={[tenantId, perms.levels.billing, perms.levels.packages].join("/")}
    packages={perms.levels.packages !== "none"} readOnly={perms.levels.billing !== "edit"} />;
}

function Notes({ packages, readOnly }: { packages: boolean; readOnly: boolean }) {
  const list = useCreditNoteList(packages);
  const { resending, resendError, resend } = useResend(list.setRows);
  const v = useVoidNote(list.setRows);
  const { loading, search, query, error: loadError, exportNotice } = list;
  const narrowed = !!search.trim() || Object.keys(query.filters).length > 0;
  const nothingYet = !loading && !loadError && !narrowed && list.page?.scopeTotal === 0;

  return (
    <div>
      <PageHeader title="Credit notes" back={{ href: "/invoices", label: "Monthly invoices" }} />

      {loadError && (
        <div className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load credit notes: {loadError}
          <Button variant="link" onClick={list.reload}>Retry</Button>
        </div>
      )}

      {!nothingYet && <CreditNotesToolbar
        searchField={list.searchField}
        setSearchField={list.setSearchField}
        search={search}
        setSearch={list.setSearch}
        statusFilter={list.statusFilter}
        setStatusFilter={list.setStatusFilter}
        filters={<TableFilters columns={columns} filters={query.filters} narrowed={narrowed}
          loadChoices={list.loadChoices} onChange={list.setFilters} onClear={list.clearAll} />}
        exporting={list.exporting}
        visibleCount={list.pending || resending.size || v.voiding.size ? 0 : list.visible.length}
        onExport={list.handleExportCsv}
      />}
      {exportNotice && (
        <div className="mb-4 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-body text-status-warning-text">
          {exportNotice} <Button variant="link" onClick={list.reload}>Refresh</Button>
        </div>
      )}

      {!nothingYet && <ListCount
        className="mb-2"
        noun="credit notes"
        total={list.page?.scopeTotal}
        shown={list.total}
        narrowed={narrowed}
      />}

      {!loadError && <CreditNotesTable
        readOnly={readOnly}
        sort={list.sort}
        loading={loading}
        narrowed={narrowed}
        visible={list.visible}
        covMap={list.covMap}
        viewer={list.viewer}
        voidOpen={v.voidOpen}
        setVoidOpen={v.setVoidOpen}
        voidReason={v.voidReason}
        setVoidReason={v.setVoidReason}
        voiding={v.voiding}
        voidError={v.voidError}
        onVoid={async note => {
          if (await v.voidNote(note)) list.reload();
        }}
        resending={resending}
        resendError={resendError}
        onResend={async (id, prior) => {
          await resend(id, prior);
          list.reload();
        }}
      />}
      <TablePager offset={query.offset} limit={query.limit} total={list.total} disabled={list.pending || list.exporting}
        onOffset={list.setOffset} />
    </div>
  );
}
