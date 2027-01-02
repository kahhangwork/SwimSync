import { Button } from "@/components/Button";
import { Tag } from "@/components/ui/Tag";
import { canGiveMessageTime, canUndo, decisionTag, isCharged } from "../domain/missedLessons";
import type { MissedLessonsState } from "../domain/useMissedLessons";
import type { RosterRow } from "../types";

export function MissedLessonTag({ row, ml }: { row: RosterRow; ml: MissedLessonsState }) {
  if (ml.waivers?.has(row.studentId)) return <Tag tone="neutral">Charge waived</Tag>;
  const decision = row.prev === "absent" ? ml.decisions.get(row.studentId) : undefined;
  if (!decision) return null;
  const { tone, text, why } = decisionTag(decision);
  return <Tag tone={tone} title={why}>{text}</Tag>;
}

export function MissedLessonActions({ row, name, cancelled, disabled, ml }: {
  row: RosterRow; name: string; cancelled: boolean; disabled: boolean; ml: MissedLessonsState;
}) {
  const decision = ml.decisions.get(row.studentId);
  if (ml.enabled) {
    if (!ml.waivers || !ml.linked?.has(row.studentId) || cancelled) return null;
    const reverse = ml.waivers.has(row.studentId);
    const eligible = row.prev === "present" || row.prev === "trial_paid" || (row.prev === "absent" && (reverse || isCharged(decision)));
    if (!eligible) return null;
    const action = reverse ? "Reverse waiver" : "Waive charge";
    return (
      <Button size="sm" variant="outline" className="ml-2 whitespace-nowrap" disabled={disabled}
        aria-label={`${action}: ${name}`} onClick={() => ml.ask(reverse ? "reverse" : "waive", row)}>
        {action}
      </Button>
    );
  }
  const undo = row.prev === "absent" && canUndo(decision, ml.perms);
  return (
    <>
      {canGiveMessageTime(row, cancelled, ml.perms, ml.charging, decision) && (
        <Button size="sm" variant="outline" className="ml-2 whitespace-nowrap" disabled={disabled} aria-label={`Message time: ${name}`} onClick={() => ml.ask("message", row)}>
          Message time
        </Button>
      )}
      {undo && (
        <Button size="sm" variant="outline" className="ml-2 whitespace-nowrap" disabled={disabled} aria-label={`Undo charge: ${name}`} onClick={() => ml.ask("undo", row)}>
          Undo charge
        </Button>
      )}
    </>
  );
}
