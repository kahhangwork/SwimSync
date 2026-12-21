"use client";
import { PageHeader } from "@/components/PageHeader";
import { useTrials } from "./domain/useTrials";
import { UnpricedNotice } from "./ui/UnpricedNotice";
import { PastUnmarkedPanel } from "./ui/PastUnmarkedPanel";
import { UpcomingTable } from "./ui/UpcomingTable";
import { TrialPricesSection } from "./ui/TrialPricesSection";
import { BookTrialModal } from "./ui/BookTrialModal";
import { ConvertTrialModal } from "./ui/ConvertTrialModal";


export default function TrialsPage() {
  const t = useTrials();


  return (
    <div>
      <PageHeader title="Trials" />

      {t.loading && <p className="text-body text-ink-muted">Loading…</p>}
      {t.loadFailed && <p role="alert">Could not load trials. <button type="button" onClick={() => t.retry()}>Retry</button></p>}
      {t.coverageError && <p role="alert">Could not load package details. <button type="button" onClick={() => t.retryCoverage()}>Retry</button></p>}
      {t.cancelError && <p role="alert">{t.cancelError}</p>}
      <fieldset hidden={t.loading || t.loadFailed} disabled={t.cancelling || !!t.rateBusy} className="min-w-0">
        <UnpricedNotice t={t} />
        {t.pickerFailed && <p role="alert">Could not load booking choices. <button type="button" onClick={() => t.retryPicker()}>Retry</button></p>}
        <PastUnmarkedPanel t={t} />
        <UpcomingTable t={t} />
        {t.pricesFailed && <p role="alert">Could not load trial prices. <button type="button" onClick={() => t.retryPrices()}>Retry</button></p>}
        {t.pricesLoading && <p>Loading trial prices…</p>}
        <div hidden={t.pricesFailed || t.pricesLoading}><TrialPricesSection t={t} /></div>
      </fieldset>

      <BookTrialModal t={t} />

      <ConvertTrialModal t={t} />
    </div>
  );
}
