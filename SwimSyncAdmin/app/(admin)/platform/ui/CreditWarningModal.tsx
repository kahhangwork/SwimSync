
import { Modal } from "@/components/Modal";

export function CreditWarningModal({
  pendingMove,
  onConfirm,
  onCancel,
}: {
  pendingMove: {
    studentId: string;
    tenantId: string;
    studentName: string;
    oldTenantName: string;
    credit: number;
    checkFailed: boolean;
  } | null;
  onConfirm: (studentId: string, tenantId: string) => void;
  onCancel: () => void;
}) {
  return (
      <Modal
        title="Credit stays with the old business"
        open={pendingMove !== null}
        onClose={onCancel}
      >
        {pendingMove && (
          <div className="space-y-4">
            <p className="text-body text-ink-secondary">
              {pendingMove.checkFailed ? (
                <>
                  Couldn&apos;t check whether{" "}
                  <strong>{pendingMove.studentName}</strong>&apos;s family holds
                  credit at <strong>{pendingMove.oldTenantName}</strong>. Credit
                  never moves between businesses (PRD §5.6), so any they have
                  there would become unspendable after the move.
                </>
              ) : (
                <>
                  <strong>{pendingMove.studentName}</strong>&apos;s family holds{" "}
                  <strong>S${pendingMove.credit.toFixed(2)}</strong> in credit at{" "}
                  <strong>{pendingMove.oldTenantName}</strong>. Credit never moves
                  between businesses (PRD §5.6), so it will become{" "}
                  <strong>unspendable</strong> once the child is moved. Settle or
                  spend it first if you can.
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => onConfirm(pendingMove.studentId, pendingMove.tenantId)}
                className="h-9 rounded-control border border-border-strong bg-surface px-4 text-body font-semibold text-status-danger-text hover:bg-status-danger-bg"
              >
                Move anyway
              </button>
              <button
                onClick={onCancel}
                className="rounded-control border border-border bg-surface px-4 py-2 text-body font-medium text-ink-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </Modal>
  );
}
