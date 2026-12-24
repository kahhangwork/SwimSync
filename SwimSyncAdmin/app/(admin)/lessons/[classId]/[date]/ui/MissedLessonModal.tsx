import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { FIELD } from "@/components/settings/fields";
import { cn } from "@/lib/utils";
import { nowForInput } from "../domain/missedLessons";
import type { MissedLessonsState } from "../domain/useMissedLessons";

export function MissedLessonModal({ ml, labels }: { ml: MissedLessonsState; labels: Map<string, string> }) {
  if (!ml.asking) return null;
  const { kind, row } = ml.asking;
  const name = labels.get(row.studentId) ?? row.name;
  const undo = kind === "undo";
  return (
    <Modal title={undo ? `Undo the charge for ${name}?` : `When did you hear about ${name}?`} open onClose={ml.close} dismissDisabled={ml.busy}>
      <div className="space-y-3 text-body">
        <p className="text-ink-secondary">
          {!undo
            ? "Enter when the family's message reached the school, such as the time on the WhatsApp message."
            : ml.asked?.reason === "charged_package"
              ? "The lesson goes back to the family's package."
              : "The family no longer pays for this lesson. If it is already on an invoice, they get a credit note."}
        </p>
        {!undo && (
          <label className="block">
            <span className="text-label font-medium text-ink-secondary">Message arrived</span>
            <input type="datetime-local" max={nowForInput()} value={ml.receivedAt} disabled={ml.busy}
              onChange={(e) => ml.setReceivedAt(e.target.value)} className={cn(FIELD, "mt-1 block w-full")} />
          </label>
        )}
        {ml.needsReason && (
          <label className="block">
            <span className="text-label font-medium text-ink-secondary">{undo ? "Reason" : "Reason. This removes the charge"}</span>
            <input value={ml.reason} disabled={ml.busy} onChange={(e) => ml.setReason(e.target.value)} className={cn(FIELD, "mt-1 block w-full")} />
          </label>
        )}
        {ml.problem && <p role="alert" className="rounded-card bg-status-danger-bg px-3 py-2 text-status-danger-text">{ml.problem}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="outline" disabled={ml.busy} onClick={ml.close}>Cancel</Button>
          <Button disabled={ml.busy || !ml.ready} onClick={ml.confirm}>{ml.busy ? "Saving…" : undo ? "Undo charge" : "Save"}</Button>
        </div>
      </div>
    </Modal>
  );
}
