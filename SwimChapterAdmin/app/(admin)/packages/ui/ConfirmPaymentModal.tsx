
import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { useLessonReview } from "@/components/LessonReview";
import { Button } from "@/components/Button";
import { money } from "../constants";
import type { Purchase } from "../types";

export function ConfirmPaymentModal({
  confirming,
  confirmError,
  confirmStart,
  setConfirmStart,
  busy,
  setConfirming,
  confirmPurchase,
}: {
  confirming: Purchase | null;
  confirmError?: string | null;
  confirmStart: string;
  setConfirmStart: (v: string) => void;
  busy: boolean;
  setConfirming: (p: Purchase | null) => void;
  confirmPurchase: (p: Purchase) => void;
}) {
  const { enabled } = useLessonReview();
  return (
    <Modal
      open={confirming !== null}
      dismissDisabled={enabled && busy}
      onClose={() => setConfirming(null)}
      title="Confirm payment received?"
    >
      <p className="text-body text-ink-secondary">
        {confirming && (
          <>
            <strong>{confirming.parent_name}</strong> — {confirming.name} for{" "}
            <strong>{money(confirming.amount_payable)}</strong>
            {confirming.discount_amount > 0 && (
              <span className="text-status-success-text">
                {" "}(after a {money(confirming.discount_amount)} referral discount
                off {money(confirming.total_value)})
              </span>
            )}
            . Confirming activates the package;{" "}
            {confirming.no_expiry
              ? "it covers lessons from the start date below and has no end date."
              : "its validity runs from the start date below."}
          </>
        )}
      </p>
      <div className="mt-4">
        <label htmlFor="confirm-start" className="inline-block text-body font-medium text-ink-secondary mb-1">Start date</label>
        <InfoTip about="Start date" text="With an offer, use its proposed start unless it needs changing. Otherwise the suggestion uses the end of the family’s current coverage." />
        {confirming?.offered_by && confirming?.start_date && (
          <p className="mb-1 text-label font-medium text-primary">
            Offered start: {confirming.start_date}
          </p>
        )}
        <input id="confirm-start"
          type="date"
          disabled={enabled && busy}
          value={confirmStart}
          onChange={(e) => setConfirmStart(e.target.value)}
          className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
        />
      </div>
      {enabled && (
        <p className="mt-4 text-body text-ink-secondary">
          The child keeps their place when the package ends. Lessons can then be charged individually.
          If the child stops, close the enrolment in Students.
        </p>
      )}
      {confirmError && <p role="alert" className="mt-4 text-body text-status-danger-text">{confirmError}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => setConfirming(null)}
          disabled={busy}
        >
          Not yet
        </Button>
        <Button
          onClick={() => confirming && confirmPurchase(confirming)}
          disabled={busy || !confirmStart}
        >
          {enabled ? (busy ? "Reviewing…" : "Review payment") : busy ? "Confirming…" : "Payment received"}
        </Button>
      </div>
    </Modal>
  );
}
