"use client";


import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { ROW_LIMIT } from "./constants";
import { useCreditNoteList } from "./domain/useCreditNoteList";
import { useResend } from "./domain/useResend";
import { useVoidNote } from "./domain/useVoidNote";
import { CreditNotesToolbar } from "./ui/CreditNotesToolbar";
import { CreditNotesTable } from "./ui/CreditNotesTable";

export default function CreditNotesPage() {
  const list = useCreditNoteList();
  const { resending, resendError, resend } = useResend(list.setNotes);
  const v = useVoidNote(list.setNotes);
  const { loading, search, capped, loadError, exportNotice } = list;

  return (
    <div>
      <PageHeader title="Credit Notes" />

      {loadError && (
        <div className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {loadError}
        </div>
      )}

      <CreditNotesToolbar
        searchField={list.searchField}
        setSearchField={list.setSearchField}
        search={search}
        setSearch={list.setSearch}
        statusFilter={list.statusFilter}
        setStatusFilter={list.setStatusFilter}
        visibleCount={list.visible.length}
        onExport={list.handleExportCsv}
      />
      {exportNotice && (
        <div className="mb-4 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-body text-status-warning-text">
          {exportNotice}
        </div>
      )}

      {!loading && capped && (
        <p className="mb-3 text-body text-status-warning-text">
          Showing the first {ROW_LIMIT}{" "}
          {search.trim() ? "matches" : "credit notes"}.{" "}
          {search.trim()
            ? "Refine your search to narrow them."
            : "Search to find a specific one."}
        </p>
      )}

      <ListCount
        className="mb-2"
        noun="credit notes"
        total={list.total}
        shown={list.visible.length}
        narrowed={search.trim() !== "" || list.statusFilter !== "All"}
      />

      <CreditNotesTable
        sort={list.sort}
        loading={loading}
        visible={list.visible}
        covMap={list.covMap}
        viewer={list.viewer}
        voidOpen={v.voidOpen}
        setVoidOpen={v.setVoidOpen}
        voidReason={v.voidReason}
        setVoidReason={v.setVoidReason}
        voiding={v.voiding}
        voidError={v.voidError}
        onVoid={v.voidNote}
        resending={resending}
        resendError={resendError}
        onResend={resend}
      />
    </div>
  );
}
