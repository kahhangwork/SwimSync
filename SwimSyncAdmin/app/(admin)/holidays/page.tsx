"use client";

import { useState } from "react";
import { HolidayClasses } from "./ui/HolidayClasses";
import Link from "next/link";
import { InfoTip } from "@/components/ui/InfoTip";
import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { useHolidays } from "./domain/useHolidays";
import { HolidaysActions } from "./ui/HolidaysActions";
import { HolidaysTable } from "./ui/HolidaysTable";
import { AddHolidayModal } from "./ui/AddHolidayModal";
import { useLessonReview } from "@/components/LessonReview";
import { YearReview } from "./ui/YearReview";
import { HolidayRecovery } from "./ui/HolidayRecovery";

const DATA_GOV_SG_URL =
  "https://data.gov.sg/datasets?query=public+holidays&resultId=d_3751791452397f1b1c80c451447e40b7";

export default function HolidaysPage() {
  const { perms, tenantId } = usePermissions();
  const { enabled } = useLessonReview();
  const readOnly = perms.levels.operations !== "edit";
  const canRecover = !readOnly && perms.levels.billing === "edit";
  const h = useHolidays(canRecover);
  const [picker, setPicker] = useState<{ date: string; school: string } | null>(null);
  const count = usePageCount(h.table.page?.scopeTotal ?? 0, { loading: h.loading, failed: h.loadFailed });

  return (
    <div>
      <PageHeader title="Holidays" />
      {enabled && !readOnly && tenantId && <YearReview key={tenantId} school={tenantId} />}

      {h.voidMsg && !h.recovery && (
        <p role="status" className="mb-4 rounded-card bg-status-success-bg px-3 py-2 text-body text-status-success-text">
          {h.voidMsg}
          {enabled && canRecover && h.voidMsg.startsWith("Voided") && <>
            {" "}Check delivery for any new <Link href="/credit-notes" className="underline">credit notes</Link>.
          </>}
          {canRecover && h.correctionSaved && <>
            {" "}Check Recorded after billing in <Link href="/invoices" className="underline">Monthly invoices</Link> for any outstanding charge.
          </>}
        </p>
      )}

      {h.error && !h.recovery && (
        <p role="alert" className="mb-4 rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">{h.error}</p>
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

      <HolidaysTable
        readOnly={readOnly}
        reviewed={enabled}
        count={
          <ListCount noun="holidays" total={count}
            shown={h.loading || h.loadFailed ? undefined : h.table.total}
            narrowed={!!h.table.query.search.trim() || Object.keys(h.table.query.filters).length > 0} />
        }
        actions={!readOnly && (
          <HolidaysActions fileInput={h.fileInput} busy={h.busy} onCsvChosen={h.onCsvChosen} onAdd={h.openAddModal} />
        )}
        note={
          <p className="mb-4 text-body-secondary text-ink-muted">
            {enabled && (readOnly
              ? <>Classes can be closed without attendance marks. Ask an administrator to check closures.{" "}</>
              : <>Void classes in advance to update family schedules. Classes can be closed without attendance marks. Use Choose classes to check or restore them.{" "}</>)}
            A voided holiday can extend each affected package.
            {perms.levels.packages !== "none" && <>
              {" "}The number of days is set in{" "}
              <Link href="/settings/packages" className="text-primary underline">Packages for sale</Link>.
            </>}
            {" "}Get Singapore public holidays from{" "}
            <a href={DATA_GOV_SG_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline">data.gov.sg</a>.
            <InfoTip about="CSV import" text="Use the Singapore holidays CSV with columns date, day and holiday. You can also add closures by hand." />
          </p>
        }
        holidays={h.holidays}
        table={h.table}
        loading={h.loading}
        busy={h.busy || !h.tenantAvailable}
        onChoose={enabled && !readOnly ? date => h.tenantId && setPicker({ date, school: h.tenantId }) : undefined}
        onVoid={h.voidDay}
        onUnvoid={h.unvoidDay}
        onRemove={h.removeHoliday}
      />

      {enabled && !readOnly && picker && picker.school === h.tenantId && (
        <HolidayClasses {...picker} onClose={() => setPicker(null)} onReview={h.reviewDay} />
      )}

      {canRecover && h.recovery && (
        <HolidayRecovery
          key={h.recovery.revision}
          {...h.recovery}
          busy={h.busy}
          message={h.voidMsg}
          error={h.error}
          onClose={h.closeRecovery}
          onCorrect={h.correctLesson}
        />
      )}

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
