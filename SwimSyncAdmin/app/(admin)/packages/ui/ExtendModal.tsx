import { Modal } from "@/components/Modal";
import { useLessonReview } from "@/components/LessonReview";
import { Button } from "@/components/Button";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { addDays, MAX_EXTENSION_DAYS } from "../domain/extension";
import type { ExtendForm, ExtendResult } from "../domain/useExtend";

const show = (date: string) => formatSgStamp(date, DMY);
const FIELD = "w-full rounded-control border border-border-strong px-3 py-2 text-body";

function Result({ result, busy, onCheck, onClose }: {
  result: ExtendResult;
  busy: boolean;
  onCheck: () => void;
  onClose: () => void;
}) {
  const { chosenEnd, savedEnd, unchecked } = result;
  return (
    <div className="space-y-4">
      <div role="status" className="space-y-2 text-body text-ink-secondary">
        {savedEnd === null ? (
          <p>
            The connection failed while saving, so the package may or may not have been extended.
            Check again before extending it.
          </p>
        ) : (
          <p>
            Extended to <strong>{show(savedEnd)}</strong>.
          </p>
        )}
        {savedEnd !== null && savedEnd !== chosenEnd && (
          <p className="text-status-danger-text">
            This is not the {show(chosenEnd)} you chose. Something else changed the end date
            at the same time.
          </p>
        )}
        {savedEnd !== null && unchecked && (
          <p>
            Nothing was drawn. Lessons already marked after the old end date could not be checked,
            and will bill as ad-hoc unless you check again.
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {unchecked && (
          <Button variant="outline" onClick={onCheck} disabled={busy}>
            {busy ? "Checking…" : "Check again"}
          </Button>
        )}
        <Button onClick={onClose} disabled={busy}>Close</Button>
      </div>
    </div>
  );
}

export function ExtendModal({ form, busy }: { form: ExtendForm; busy: boolean }) {
  const { enabled } = useLessonReview();
  const { extending, closeExtend, mode, setMode, extendWeeks, setExtendWeeks, extendDate,
    setExtendDate, extendReason, setExtendReason, extendError, plan, result, submitExtend, checkAgain } = form;
  if (!extending) return null;
  const end = extending.expires_on;

  return (
    <Modal
      open
      onClose={closeExtend}
      dismissDisabled={busy}
      title={`Extend ${extending.name}`}
    >
      {result ? <Result result={result} busy={busy} onCheck={checkAgain} onClose={closeExtend} /> : (
        <div className="space-y-4">
          <p className="text-body text-ink-secondary">
            A discretionary extension for <strong>{extending.parent_name}</strong>, added on top of any
            public-holiday extension. Currently expires <strong>{end ? show(end) : "—"}</strong>.
          </p>
          <fieldset disabled={busy} className="space-y-4">
            <div className="flex flex-wrap gap-4 text-body text-ink">
              <label className="flex items-center gap-2">
                <input type="radio" name="extend-mode" checked={mode === "weeks"} onChange={() => setMode("weeks")} />
                Add weeks
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="extend-mode" checked={mode === "date"} onChange={() => setMode("date")} />
                Choose an end date
              </label>
            </div>
            {mode === "weeks" ? (
              <div>
                <label htmlFor="extend-weeks" className="mb-1 block text-body font-medium text-ink-secondary">
                  Extra weeks
                </label>
                <input id="extend-weeks" value={extendWeeks} inputMode="numeric" className={FIELD}
                  onChange={(e) => setExtendWeeks(e.target.value)} />
              </div>
            ) : (
              <div>
                <label htmlFor="extend-date" className="mb-1 block text-body font-medium text-ink-secondary">
                  New end date
                </label>
                <input id="extend-date" type="date" value={extendDate} className={FIELD}
                  min={end ? addDays(end, 1) : undefined}
                  max={end ? addDays(end, MAX_EXTENSION_DAYS) : undefined}
                  onChange={(e) => setExtendDate(e.target.value)} />
              </div>
            )}
            {"end" in plan && (
              <p className="text-body text-ink" data-testid="extend-preview">
                New end date: <strong>{show(plan.end)}</strong> (+{plan.days} day{plan.days === 1 ? "" : "s"}).
                {plan.end < todayInSg() && " This date has passed, so the package will still have ended."}
              </p>
            )}
            <div>
              <label htmlFor="extend-reason" className="mb-1 block text-body font-medium text-ink-secondary">
                Reason <span className="text-ink-muted">(optional)</span>
              </label>
              <input id="extend-reason" value={extendReason} placeholder="Goodwill" className={FIELD}
                onChange={(e) => setExtendReason(e.target.value)} />
            </div>
          </fieldset>
          {extendError && <p role="alert" className="text-body text-status-danger-text">{extendError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeExtend} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitExtend} disabled={busy}>
              {enabled ? (busy ? "Reviewing…" : "Review extension") : busy ? "Extending…" : "Extend package"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
