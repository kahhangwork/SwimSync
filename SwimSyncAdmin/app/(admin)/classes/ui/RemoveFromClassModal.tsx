import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { RemoveFromClassState } from "../domain/useRemoveFromClass";

// Confirm removing an enrolled child from the open class. The wording matches
// the Students page's "Remove from class?" (StatusChangeModal) — one action,
// one explanation, wherever it is pressed.
export function RemoveFromClassModal({ r }: { r: RemoveFromClassState }) {
  const t = r.target;
  return (
    <Modal
      title={t ? `Remove ${t.fullName} from ${t.classTitle}?` : ""}
      open={t !== null}
      onClose={r.close}
    >
      {t && (
        <div className="space-y-4">
          <p className="text-body text-ink-secondary">
            They come off this class&apos;s roster only.{" "}
            {t.otherClasses > 0
              ? "Their other classes are untouched."
              : "This is their only class, so they return to Unassigned for you to place elsewhere."}{" "}
            The enrolment is closed, not deleted.
          </p>
          <p className="rounded-control border border-border bg-ground px-3 py-2 text-label text-ink-secondary">
            Attendance and billing history are kept, and lessons they have
            already attended this month will still be invoiced. Any credit
            balance is untouched.
          </p>
          {r.error && (
            <p role="alert" className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
              {r.error}
            </p>
          )}
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={r.close}>
              Cancel
            </Button>
            <Button className="flex-1" disabled={r.busy} onClick={r.confirm}>
              {r.busy ? "Removing…" : "Remove"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
