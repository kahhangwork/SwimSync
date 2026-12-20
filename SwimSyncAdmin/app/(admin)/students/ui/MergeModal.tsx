
import { PhoneInput } from "@/components/PhoneInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { MergeState } from "../domain/useMerge";

export function MergeModal({ merge }: { merge: MergeState }) {
  const { merging } = merge;
  return (
    <Modal open={merging !== null} onClose={merge.close} dismissDisabled={!!merge.progress} title={merge.repair ? "Check the duplicate’s phone" : "Merge these two records?"}>
      {merging && (
        <div className="space-y-4">
          <div className="rounded-card border border-border p-3">
            <p className="text-label font-semibold uppercase tracking-wide text-ink-muted">
              Kept
            </p>
            <p className="mt-1 font-medium text-ink">
              {merging.survivor.full_name}
            </p>
            <p className="text-body text-ink-muted">
              {merging.survivor.lessons} lesson
              {merging.survivor.lessons === 1 ? "" : "s"} recorded
              {merging.survivor.date_of_birth
                ? ` · born ${merging.survivor.date_of_birth}`
                : " · no date of birth"}
            </p>
          </div>

          <div className="rounded-card border border-border p-3">
            <p className="text-label font-semibold uppercase tracking-wide text-ink-muted">
              {merge.repair ? "Duplicate" : "Deleted"}
            </p>
            <p className="mt-1 font-medium text-ink">
              {merging.duplicate.full_name}
            </p>
            <p className="text-body text-ink-muted">
              {merging.duplicate.lessons} lesson
              {merging.duplicate.lessons === 1 ? "" : "s"} recorded
              {merging.duplicate.date_of_birth
                ? ` · born ${merging.duplicate.date_of_birth}`
                : " · no date of birth"}
            </p>
          </div>

          {merge.progress ? <p role="status">{merge.progress}</p> : merge.repair ? (
            <div className="space-y-3 text-body">
              <p>
                The kept record has no provisional phone. Correct or clear the provisional
                number for {merging.duplicate.full_name} before merging. This leaves the
                parent’s account unchanged. Review the pair again after saving.
              </p>
              {merge.confirmClear ? (
                <p role="alert">Clear the duplicate’s provisional number?</p>
              ) : (
                <div>
                  <p className="font-medium">Provisional phone</p>
                  <PhoneInput label="Provisional phone" value={merge.phone} onChange={merge.setPhone} />
                </div>
              )}
            </div>
          ) : merge.ready ? (
            <>
              <p className="text-body text-ink-secondary">
                The parent account, any trial bookings and any settlements move
                across to the record being kept, along with a date of birth or
                gender it is missing. Nothing already recorded on the kept record
                is overwritten. This cannot be undone.
              </p>

              {merging.eitherWay && (
                <p className="rounded-card bg-status-warning-bg px-3 py-2 text-label text-status-warning-text">
                  Neither record has any lessons, so it does not matter much which
                  survives — but check the spelling of the name you are keeping.
                </p>
              )}

            </>
          ) : merge.mergeBusy ? <p role="status">Checking the records…</p> : null}

          {merge.mergeError && (
            <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
              {merge.mergeError}
            </p>
          )}

          <div className="flex gap-2">
            {merge.progress ? null : merge.repair ? (
              <>
                <Button
                  disabled={merge.mergeBusy}
                  variant={merge.confirmClear ? "danger" : "primary"}
                  onClick={() => merge.submit(merge.confirmClear ? "clear" : "correct")}
                >
                  {merge.confirmClear ? "Confirm clear" : "Save correction"}
                </Button>
                <Button variant="outline" disabled={merge.mergeBusy} onClick={() => merge.setConfirmClear(!merge.confirmClear)}>
                  {merge.confirmClear ? "Keep number" : "Clear number"}
                </Button>
              </>
            ) : merge.ready && (
              <Button disabled={merge.mergeBusy} onClick={() => merge.submit("merge")}>
                {merge.mergeBusy ? "Merging…" : "Merge them"}
              </Button>
            )}
            <Button variant="outline" disabled={!!merge.progress} onClick={merge.close}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
