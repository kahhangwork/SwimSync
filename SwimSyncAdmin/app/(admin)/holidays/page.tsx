"use client";


import { InfoTip } from "@/components/ui/InfoTip";
import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { useHolidays } from "./domain/useHolidays";
import { HolidaysActions } from "./ui/HolidaysActions";
import { HolidaysTable } from "./ui/HolidaysTable";
import { AddHolidayModal } from "./ui/AddHolidayModal";

const DATA_GOV_SG_URL =
  "https://data.gov.sg/datasets?query=public+holidays&resultId=d_3751791452397f1b1c80c451447e40b7";

export default function HolidaysPage() {
  const { perms } = usePermissions();
  const readOnly = perms.levels.operations !== "edit";
  const h = useHolidays();
  const count = usePageCount(h.table.page?.scopeTotal ?? 0, { loading: h.loading, failed: h.loadFailed });

  return (
    <div>
      <PageHeader title="Holidays" />

      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 min-[1100px]:flex-nowrap">
        <p className="text-body text-ink-muted">
          Download Singapore public holidays from{" "}
          <a href={DATA_GOV_SG_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline">
            data.gov.sg
          </a><InfoTip about="CSV import" text="Use the Singapore holidays CSV with columns date, day and holiday. You can also add closures by hand." />
        </p>
        {!readOnly && <div className="shrink-0">
          <HolidaysActions
            fileInput={h.fileInput}
            busy={h.busy}
            onCsvChosen={h.onCsvChosen}
            onAdd={h.openAddModal}
          />
        </div>}
      </div>

      <div className="mb-4 flex items-center gap-2 rounded-control bg-ground px-3 py-2 text-body text-ink-secondary">
        <label htmlFor="ext-days">A voided holiday extends each affected package by</label>
        <input
          disabled={h.extensionUnavailable || perms.levels.packages !== "edit"}
          id="ext-days"
          type="number"
          min={0}
          max={90}
          value={h.extDays ?? ""}
          onChange={(e) => h.setExtDays(Number(e.target.value))}
          onBlur={(e) => h.saveExtDays(Number(e.target.value))}
          className="w-16 rounded-control border border-border-strong px-2 py-1 text-body"
        />
        <span>day{h.extDays === 1 ? "" : "s"}.</span>
      </div>

      {!h.settingsPending && h.extensionUnavailable && h.tenantAvailable && (
        <p role="alert" className="mb-4 text-body text-status-danger-text">
          Could not load the package extension. Refresh the page to try again.
        </p>
      )}

      {h.voidMsg && (
        <p className="mb-4 rounded-card bg-status-success-bg px-3 py-2 text-body text-status-success-text">{h.voidMsg}</p>
      )}

      {h.error && (
        <p className="mb-4 rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">{h.error}</p>
      )}

      {h.importResult && (
        <div className="mb-4 rounded-control bg-ground px-3 py-2 text-body">
          <p className="font-medium text-ink">
            Imported {h.importResult.added} holiday{h.importResult.added === 1 ? "" : "s"}.
          </p>
          {h.importResult.errors.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-status-warning-text">
              {h.importResult.errors.slice(0, 8).map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
              {h.importResult.errors.length > 8 && (
                <li>…and {h.importResult.errors.length - 8} more.</li>
              )}
            </ul>
          )}
        </div>
      )}

      <ListCount className="mb-2" noun="holidays" total={count}
        shown={h.loading || h.loadFailed ? undefined : h.table.total}
        narrowed={!!h.table.query.search.trim() || Object.keys(h.table.query.filters).length > 0} />

      <HolidaysTable
        readOnly={readOnly}
        holidays={h.holidays}
        table={h.table}
        loading={h.loading}
        busy={h.busy || !h.tenantAvailable}
        onVoid={h.voidDay}
        onUnvoid={h.unvoidDay}
        onRemove={h.removeHoliday}
      />

      <AddHolidayModal
        open={!readOnly && h.addModal}
        newDate={h.newDate}
        newName={h.newName}
        formError={h.formError}
        busy={h.busy}
        onClose={() => h.setAddModal(false)}
        onDate={h.setNewDate}
        onName={h.setNewName}
        onAdd={h.addHoliday}
      />
    </div>
  );
}
