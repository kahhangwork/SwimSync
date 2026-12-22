"use client";
import { PageHeader } from "@/components/PageHeader";
import { usePermissions } from "@/components/PermissionsProvider";
import { useTrials } from "./domain/useTrials";
import { UnpricedNotice } from "./ui/UnpricedNotice";
import { PastUnmarkedPanel } from "./ui/PastUnmarkedPanel";
import { UpcomingTable } from "./ui/UpcomingTable";
import { BookTrialModal } from "./ui/BookTrialModal";
import { ConvertTrialModal } from "./ui/ConvertTrialModal";


export default function TrialsPage() {
  const t = useTrials();
  const canBook = usePermissions().perms.levels.operations === "edit";


  return (
    <div>
      <PageHeader title="Trials" />

      {t.loading && <p className="text-body text-ink-muted">Loading…</p>}
      {t.loadFailed && <p role="alert">Could not load trials. <button type="button" onClick={() => t.retry()}>Retry</button></p>}
      {t.coverageError && <p role="alert">Could not load package details. <button type="button" onClick={() => t.retryCoverage()}>Retry</button></p>}
      {t.cancelError && <p role="alert">{t.cancelError}</p>}
      <fieldset hidden={t.loading || t.loadFailed} disabled={t.cancelling} className="min-w-0">
        <UnpricedNotice t={t} />
        {t.pricesFailed && <p role="alert">Could not load trial prices. <button type="button" onClick={() => t.retryPrices()}>Retry</button></p>}
        {t.pickerFailed && <p role="alert">Could not load booking choices. <button type="button" onClick={() => t.retryPicker()}>Retry</button></p>}
        <PastUnmarkedPanel t={t} />
        <UpcomingTable t={t} canBook={canBook} />
      </fieldset>

      <BookTrialModal t={t} />

      <ConvertTrialModal t={t} />
    </div>
  );
}
