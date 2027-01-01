import { SettingsCard } from "@/components/settings/fields";
import { InfoTip } from "@/components/ui/InfoTip";
import { usePayNow } from "../domain/usePayNow";
import { PayNowNumber } from "./PayNowNumber";

export function PayNowCard() {
  const model = usePayNow();
  const { numbers, failed } = model;
  return (
    <div className="mt-4 max-w-3xl space-y-4">
      <SettingsCard title="Where parents pay">
        {failed ? (
          <p role="alert" className="px-4 py-3.5 text-body text-status-danger-text">
            Could not load your PayNow numbers.{" "}
            <button type="button" className="font-semibold text-primary" onClick={() => model.retry()}>Retry</button>
          </p>
        ) : numbers ? (
          <>
            <PayNowNumber kind="uen" numbers={numbers} model={model} />
            <PayNowNumber kind="mobile" numbers={numbers} model={model} />
          </>
        ) : (
          <p className="px-4 py-3.5 text-body text-ink-muted">Loading…</p>
        )}
      </SettingsCard>
      <div className="flex items-center text-body text-ink-secondary">
        <p>A confirmed number goes on every unpaid bill, including bills already sent.</p>
        <InfoTip about="PayNow details" text="The QR fixes the amount and reference. Use a UEN so the reference appears on your bank statement. With a mobile number, this depends on the bank." />
      </div>
    </div>
  );
}
