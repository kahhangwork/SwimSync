
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { money } from "../constants";
import type { Purchase } from "../types";

export function CancelModal({
  cancelling,
  busy,
  setCancelling,
  cancelPurchase,
}: {
  cancelling: Purchase | null;
  busy: boolean;
  setCancelling: (p: Purchase | null) => void;
  cancelPurchase: (p: Purchase) => void;
}) {
  return (
    <Modal
      open={cancelling !== null}
      onClose={() => setCancelling(null)}
      title={
        cancelling?.status === "pending"
          ? "Decline this request?"
          : "Cancel this package?"
      }
    >
      {cancelling && (
        <p className="mb-3 break-words text-body text-ink">
          <strong>{cancelling.parent_name}</strong> · {cancelling.name}
          {cancelling.reference_number && ` · ${cancelling.reference_number}`}
        </p>
      )}
      <p className="text-body text-ink-secondary">
        {cancelling?.status === "pending" ? (
          "The request is withdrawn. Nothing was charged."
        ) : (
          <>
            <strong>{money(cancelling?.value_remaining ?? 0)}</strong>{" "}
            remains on this package. Cancelling freezes it at that amount. If
            you refund the family, record it on the cancelled package
            afterwards.
          </>
        )}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => setCancelling(null)}
          disabled={busy}
        >
          Keep it
        </Button>
        <Button
          variant="danger"
          onClick={() => cancelling && cancelPurchase(cancelling)}
          disabled={busy}
        >
          {busy ? "Working…" : cancelling?.status === "pending" ? "Decline" : "Cancel package"}
        </Button>
      </div>
    </Modal>
  );
}
