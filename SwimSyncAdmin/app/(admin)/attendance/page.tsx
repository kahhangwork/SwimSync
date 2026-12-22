"use client";


import { PageHeader } from "@/components/PageHeader";
import { useAttendance } from "./domain/useAttendance";
import { AttendanceFilters } from "./ui/AttendanceFilters";
import { AttendanceTable } from "./ui/AttendanceTable";
import { MakeupModal } from "./ui/MakeupModal";
import { ListCount } from "@/components/ListCount";
import { TablePager } from "@/components/TablePager";
import { usePermissions } from "@/components/PermissionsProvider";

export default function AttendancePage() {
  const a = useAttendance();
  const { perms } = usePermissions();
  const { from, to } = a.query.filters;
  const reversed = from?.[0] && to?.[0] && from[0] > to[0];
  const editable = perms.levels.operations === "edit";

  return (
    <div>
      <PageHeader title="Attendance" />

      <AttendanceFilters
        query={a.query}
        change={a.change}
        loadChoices={a.loadChoices}
        exportDisabled={a.pending || a.exporting || !a.visible.length}
        onClear={a.clearAll}
        onExport={a.handleExportCsv}
      />

      {a.exportNotice && (
        <div className="mb-3 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-3 text-body text-status-warning-text">
          {a.exportNotice} If coaches are still recording marks, try a date range that ends before today.
        </div>
      )}

      {a.mkSuccess && (
        <div className="mb-3 flex items-start gap-3 rounded-card border border-status-success-border bg-status-success-bg px-4 py-3 text-body text-status-success-text">
          <span className="flex-1">{a.mkSuccess}</span>
          <button onClick={() => a.setMkSuccess(null)} className="font-semibold text-status-success-text hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {a.error && <p role="alert" className="mb-3 text-status-danger-text">Could not load attendance records. {a.error}</p>}
      {((a.error && !reversed) || a.exportNotice) && <button type="button" onClick={a.reload} className="text-primary">Refresh attendance</button>}
      {editable && a.seedError && <p role="alert">Could not load make-up options. Reload the page to try again.</p>}

      <ListCount noun="attendance records" className="mb-2" total={a.page?.scopeTotal}
        shown={a.total} narrowed={a.anyFilter} />
      <AttendanceTable
        loading={a.loading}
        visible={a.visible}
        loadError={a.error}
        anyFilter={a.anyFilter}
        covMap={a.covMap}
        classColour={a.classColour}
        sort={a.sort}
        canBookMakeup={row => editable && a.canBookMakeup(row)}
        openMakeup={a.openMakeup}
      />

      {a.page && <TablePager offset={a.query.offset} limit={a.query.limit} total={a.total}
        disabled={a.pending || a.exporting} onOffset={a.setOffset} />}

      <MakeupModal
        makeupRow={a.makeupRow}
        makeupHome={a.makeupHome}
        makeupHosts={a.makeupHosts}
        mkHost={a.mkHost}
        mkDate={a.mkDate}
        mkBusy={a.mkBusy}
        mkError={a.mkError}
        onClose={() => a.setMakeupRow(null)}
        onHost={a.setMkHost}
        onDate={a.setMkDate}
        datesFor={a.makeupDatesFor}
        onBook={a.handleBookMakeup}
      />
    </div>
  );
}
