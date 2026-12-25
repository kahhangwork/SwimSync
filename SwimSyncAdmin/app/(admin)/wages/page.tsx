"use client";

import { PageHeader } from "@/components/PageHeader";
import { useWages } from "./domain/useWages";
import { usePayroll } from "./domain/usePayroll";
import { usePresence } from "./domain/usePresence";
import { PayrollCard } from "./ui/PayrollCard";
import { PresenceCard } from "./ui/PresenceCard";

export default function WagesPage() {
  const w = useWages();
  const pay = usePayroll(w.tenantId, w.coaches, w.setBusy, w.setMessage);

  const presence = usePresence(w.tenantId, pay.period);

  if (w.loading) return <p>Loading wages…</p>;
  if (w.failed || !w.tenantId) {
    return (
      <div>
        <PageHeader title="Monthly pay" />
        <div className="rounded-card border border-border bg-surface p-6 text-ink-secondary">
          {w.failed ? (
            <div role="alert">
              Could not load wages. <button className="font-semibold text-primary" onClick={() => w.retry()}>Retry</button>
            </div>
          ) : "Wages are run per business, and your account is not attached to one."}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Monthly pay" />

      <PresenceCard p={presence} />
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
    </div>
  );
}
