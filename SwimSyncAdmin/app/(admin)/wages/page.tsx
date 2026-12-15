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

  if (!w.tenantId) {
    return (
      <div>
        <PageHeader title="Wages" subtitle="Pay your coaches from attendance" />
        <div className="rounded-card border border-border bg-surface p-6 text-ink-secondary">
          Wages are run per business, and your account is not attached to one.
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Wages"
        subtitle="Calculated from the lessons your coaches actually taught"
      />

      <PayrollCard
        period={pay.period}
        setPeriod={pay.setPeriod}
        handleRun={pay.handleRun}
        busy={w.busy}
        message={w.message}
        loadError={pay.loadError}
        loadingPayouts={pay.loadingPayouts}
        payouts={pay.payouts}
        payoutSort={pay.payoutSort}
        visiblePayouts={pay.visiblePayouts}
        expanded={pay.expanded}
        setExpanded={pay.setExpanded}
        handleMarkPaid={pay.handleMarkPaid}
      />

      <RatesCard
        rateSort={w.rateSort}
        visibleCoaches={w.visibleCoaches}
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
        rainPays={w.rainPays}
        setRainPays={w.setRainPays}
        runDay={w.runDay}
        setRunDay={w.setRunDay}
        updateTenant={w.updateTenant}
      />

    </div>
  );
}
