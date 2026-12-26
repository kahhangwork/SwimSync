import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { FIELD } from "@/components/settings/fields";
import { cn } from "@/lib/utils";
import { nowForInput } from "../domain/missedLessons";
import { STATUS_LABEL, type DbStatus } from "../domain/lessonMarking";
import type { MissedLessonsState } from "../domain/useMissedLessons";

export function MissedLessonModal({ ml, labels }: { ml: MissedLessonsState; labels: Map<string, string> }) {
  if (!ml.asking) return null;
  const { kind, row } = ml.asking;
  const name = labels.get(row.studentId) ?? row.name;
  const undo = kind === "undo";
  const reviewing = kind === "waive" || kind === "reverse" || kind === "correct";
  const title = kind === "waive" ? `Waive the charge for ${name}?`
    : kind === "reverse" ? `Reverse the waiver for ${name}?`
    : kind === "correct" ? (row.prev === "holiday" ? `Correct the holiday mark for ${name}?` : `Change ${name}’s mark to public holiday?`)
    : undo ? `Undo the charge for ${name}?`
    : `When did you hear about ${name}?`;
  return (
    <Modal title={title} open onClose={ml.close} dismissDisabled={ml.busy}>
      <div className="space-y-3 text-body">
        <p className="text-ink-secondary">
          {kind === "correct"
            ? "This corrects one child’s attendance and may change coach pay and family charges. Check with the staff who marked this lesson."
            : reviewing
            ? "Attendance and coach pay stay the same. Review the family’s charges before you confirm."
            : !undo
            ? "Enter when the family's message reached the school, such as the time on the WhatsApp message."
            : ml.asked?.reason === "charged_package"
              ? "The lesson goes back to the family's package."
              : "The family no longer pays for this lesson. If it is already on an invoice, they get a credit note."}
        </p>
        {kind === "correct" && row.prev === "holiday" && (
          <label className="block">
            <span className="text-label font-medium text-ink-secondary">Correct mark</span>
            <select value={ml.mark} disabled={ml.busy} onChange={(event) => ml.setMark(event.target.value as DbStatus | "")}
              className={cn(FIELD, "mt-1 block w-full")}>
              <option value="">Choose a mark</option>
              {ml.replacements.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
        )}
        {kind === "message" && (
          <label className="block">
            <span className="text-label font-medium text-ink-secondary">Message arrived</span>
            <input type="datetime-local" max={nowForInput()} value={ml.receivedAt} disabled={ml.busy}
              onChange={(e) => ml.setReceivedAt(e.target.value)} className={cn(FIELD, "mt-1 block w-full")} />
          </label>
        )}
        {ml.needsReason && (
          <label className="block">
            <span className="text-label font-medium text-ink-secondary">{kind === "message" ? "Reason. This removes the charge" : "Reason"}</span>
            <input value={ml.reason} disabled={ml.busy} onChange={(e) => ml.setReason(e.target.value)} className={cn(FIELD, "mt-1 block w-full")} />
          </label>
        )}
        {ml.problem && <p role="alert" className="rounded-card bg-status-danger-bg px-3 py-2 text-status-danger-text">{ml.problem}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="outline" disabled={ml.busy} onClick={ml.close}>Cancel</Button>
          <Button disabled={ml.busy || !ml.ready} onClick={ml.confirm}>
            {reviewing ? (ml.busy ? "Reviewing…" : "Review changes") : ml.busy ? "Saving…" : undo ? "Undo charge" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
