
import { Modal } from "@/components/Modal";

export function SuspendModal({
  suspendModal,
  suspendBusy,
  suspendError,
  onConfirm,
  onClose,
}: {
  suspendModal: { tenantId: string; tenantName: string; suspended: boolean } | null;
  suspendBusy: boolean;
  suspendError: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
        <Modal
          title={
            suspendModal?.suspended
              ? `Unsuspend ${suspendModal?.tenantName ?? ""}?`
              : `Suspend ${suspendModal?.tenantName ?? ""}?`
          }
          open={suspendModal !== null}
          onClose={onClose}
          dismissDisabled={suspendBusy}
        >
          {suspendModal?.suspended ? (
            <p className="mb-4 text-body text-ink-secondary">
              Staff logins come back and the app lights up again for this
              business&apos;s families. Staff who were individually disabled
              before the suspension stay disabled.
            </p>
          ) : (
            <p className="mb-4 text-body text-ink-secondary">
              The app goes dark for this business&apos;s staff and families:
              staff logins are blocked, parents stop seeing this
              business&apos;s data (a family with another business keeps that
              one), and no new invoices are generated.{" "}
              <span className="font-medium">
                Already-sent invoice links keep working
              </span>{" "}
              — settling outstanding invoices before suspending is the
              owner&apos;s responsibility.
            </p>
          )}
          {suspendError && (
            <p className="mb-3 text-body font-medium text-status-danger-text">
              {suspendError}
            </p>
          )}
          <div className="flex gap-3">
            <button
              onClick={onConfirm}
              disabled={suspendBusy}
              className={`h-9 rounded-control border px-4 text-body font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
                suspendModal?.suspended
                  ? "border-transparent bg-primary text-white hover:bg-primary-hover"
                  : "border-border-strong bg-surface text-status-danger-text hover:bg-status-danger-bg"
              }`}
            >
              {suspendBusy
                ? suspendModal?.suspended
                  ? "Unsuspending…"
                  : "Suspending…"
                : suspendModal?.suspended
                  ? "Unsuspend this business"
                  : "Suspend this business"}
            </button>
            <button
              onClick={onClose}
              disabled={suspendBusy}
              className="rounded-control border border-border bg-surface px-4 py-2 text-body font-medium text-ink-secondary disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </Modal>
  );
}
