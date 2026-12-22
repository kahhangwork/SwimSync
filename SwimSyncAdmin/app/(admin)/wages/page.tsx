"use client";

import { PageHeader } from "@/components/PageHeader";
import { useWages } from "./domain/useWages";
import { usePayroll } from "./domain/usePayroll";
import { useRateEditor } from "./domain/useRateEditor";
import { PolicyCard } from "./ui/PolicyCard";
import { RatesCard } from "./ui/RatesCard";
import { PayrollCard } from "./ui/PayrollCard";

export default function WagesPage() {
  const w = useWages();
  const pay = usePayroll(w.tenantId, w.coaches, w.setBusy, w.setMessage);
  const rate = useRateEditor(w.tenantId, w.loadCoaches, w.setBusy, w.setMessage);

  if (w.loading) return <p>Loading wages…</p>;
  if (w.failed || !w.tenantId) {
    return (
      <div>
        <PageHeader title="Monthly pay" />
        <div className="rounded-card border border-border bg-surface p-6 text-ink-secondary">
          {w.failed ? (
            <div role="alert">
              {w.message} Could not load wages. <button className="font-semibold text-primary" onClick={() => w.retry()}>Retry</button>
            </div>
          ) : "Wages are run per business, and your account is not attached to one."}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Monthly pay" />

      <PayrollCard
        period={pay.period}
        setPeriod={pay.setPeriod}
        handleRun={pay.handleRun}
        busy={w.busy}
        message={w.message}
        loadError={pay.loadError}
        loadingPayouts={pay.loadingPayouts}
        payouts={pay.payouts}
        retry={pay.retry}
        expanded={pay.expanded}
        setExpanded={pay.setExpanded}
        handleMarkPaid={pay.handleMarkPaid}
      />

      <RatesCard
        coaches={w.coaches}
        rateFor={rate.rateFor}
        setRateFor={rate.setRateFor}
        rateRole={rate.rateRole}
        setRateRole={rate.setRateRole}
        rateAmount={rate.rateAmount}
        setRateAmount={rate.setRateAmount}
        rateUnit={rate.rateUnit}
        setRateUnit={rate.setRateUnit}
        rateFrom={rate.rateFrom}
        setRateFrom={rate.setRateFrom}
        busy={w.busy}
        handleSaveRate={rate.handleSaveRate}
      />

      <PolicyCard
        busy={w.busy}
        rainPays={w.rainPays}
        setRainPays={w.setRainPays}
        runDay={w.runDay}
        setRunDay={w.setRunDay}
        updateTenant={w.updateTenant}
      />

    </div>
  );
}
