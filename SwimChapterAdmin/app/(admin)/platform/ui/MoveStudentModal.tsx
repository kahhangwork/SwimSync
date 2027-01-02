
import { Modal } from "@/components/Modal";
import type { PendingMove } from "../types";

export function MoveStudentModal({
  pendingMove,
  onConfirm,
  onCancel,
}: {
  pendingMove: PendingMove | null;
  onConfirm: (move: PendingMove) => void;
  onCancel: () => void;
}) {
  const creditAtRisk =
    pendingMove !== null && (pendingMove.checkFailed || pendingMove.strandedCredit > 0);

  return (
      <Modal
        title={
          creditAtRisk
            ? "Credit stays with the old business"
            : `Move ${pendingMove?.studentName ?? ""}?`
        }
        open={pendingMove !== null}
        onClose={onCancel}
      >
        {pendingMove && (
          <div className="space-y-4">
            <p className="text-body text-ink-secondary">
              <strong>{pendingMove.studentName}</strong> moves from{" "}
              {pendingMove.oldTenantName} to{" "}
              <strong>{pendingMove.newTenantName}</strong>.{" "}
              {pendingMove.classTitles === null ? (
                <>
                  Couldn&apos;t check which classes they are in. Any enrolment
                  they have closes.
                </>
              ) : pendingMove.classTitles.length === 0 ? (
                <>They are not enrolled in any class.</>
              ) : (
                <>
                  Their enrolment in{" "}
                  <strong>{pendingMove.classTitles.join(", ")}</strong> closes.
                </>
              )}
            </p>
            {(creditAtRisk || pendingMove.credit > 0) && (
              <p className="text-body text-ink-secondary">
                {pendingMove.checkFailed ? (
                  <>
                    Couldn&apos;t check whether{" "}
                    <strong>{pendingMove.studentName}</strong>&apos;s family holds
                    credit at <strong>{pendingMove.oldTenantName}</strong>. Credit
                    never moves between businesses (PRD §5.6), so any they have
                    there could become unspendable after the move.
                  </>
                ) : (
                  <>
                    <strong>{pendingMove.studentName}</strong>&apos;s family holds{" "}
                    <strong>S${pendingMove.credit.toFixed(2)}</strong> in credit at{" "}
                    <strong>{pendingMove.oldTenantName}</strong>. Credit never moves
                    between businesses (PRD §5.6)
                    {pendingMove.strandedCredit === 0 ? (
                      <>, so it stays there for the family&apos;s other children.</>
                    ) : (
                      <>
                        . Once the child is moved,{" "}
                        {pendingMove.strandedCredit < pendingMove.credit
                          ? `S$${pendingMove.strandedCredit.toFixed(2)} of it`
                          : "it"}{" "}
                        can only pay invoices still to come for lessons they
                        already took there. Whatever is left after those becomes{" "}
                        <strong>unspendable</strong>. Settle or spend it first if
                        you can.
                      </>
                    )}
                  </>
                )}
              </p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => onConfirm(pendingMove)}
                className="h-9 rounded-control border border-border-strong bg-surface px-4 text-body font-semibold text-status-danger-text hover:bg-status-danger-bg"
              >
                {creditAtRisk ? "Move anyway" : "Move child"}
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
