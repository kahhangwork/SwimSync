import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import type { EndDateForm } from "../domain/useEndDate";

export function EndDateModal({ form, busy, charging }: { form: EndDateForm; busy: boolean; charging: boolean }) {
  const { target, error, restoredTo, close, save } = form;
  const removing = target !== null && !target.no_expiry;
  const ended = restoredTo !== null && restoredTo < todayInSg();

  return (
    <Modal open={target !== null} onClose={close} title={removing ? "Remove the end date?" : "Restore the end date?"}>
      {target && (
        <div className="space-y-3 text-body text-ink-secondary">
          <p className="break-words text-ink">
            <strong>{target.parent_name}</strong> · {target.name} · {target.lessons_remaining}{" "}
            {target.lessons_remaining === 1 ? "lesson" : "lessons"} left
          </p>
          {restoredTo ? (
            <p role="status">
              {ended ? "It ended on " : "It now ends on "}
              <strong className="text-ink">{formatSgStamp(restoredTo, { day: "numeric", month: "short", year: "numeric" })}</strong>.
              {ended && " Use Extend to give the family more time."}
            </p>
          ) : removing ? (
            <>
              <p>The family can use the lessons left at any time.</p>
              <p>Each lesson missed without notice from now on uses 1 lesson. Lessons already missed don&rsquo;t change.</p>
            </>
          ) : (
            <>
              <p>The package gets back the end date it was sold with, plus any extensions. If that date has passed, the lessons left can&rsquo;t be used until you extend it.</p>
              {charging && <p>From now on, a missed lesson no longer uses a lesson from this package.</p>}
            </>
          )}
          {error && <p role="alert" className="text-status-danger-text">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={close} disabled={busy}>{restoredTo ? "Close" : "Cancel"}</Button>
            {!restoredTo && (
              <Button onClick={save} disabled={busy}>
                {busy ? "Saving…" : removing ? "Remove end date" : "Restore end date"}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
