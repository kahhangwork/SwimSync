import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { formatSgStamp } from "@/lib/lessonDates";
import type { MissedLessonsState } from "../domain/useMissedLessons";

const actions = new Map([
  ["waive", "Charge waived"],
  ["reverse", "Waiver reversed"],
  ["correct", "Attendance corrected"],
  ["confirm_family", "Family confirmed"],
]);

export function ReviewHistory({ history, labels }: {
  history: NonNullable<MissedLessonsState["history"]>;
  labels: ReadonlyMap<string, string>;
}) {
  const { events, show, close, open } = history;
  return (
    <>
      <Button size="sm" variant="outline" onClick={show}>Review history</Button>
      <Modal title="Review history" open={open} onClose={close} size="lg">
        {events === undefined ? (
          <p role="status">Loading review history…</p>
        ) : events === null ? (
          <p role="alert" className="text-body text-status-danger-text">
            Could not load review history. <Button variant="ghost" onClick={show}>Retry</Button>
          </p>
        ) : !events.length ? (
          <p className="text-body text-ink-secondary">No reviews recorded for this lesson.</p>
        ) : (
          <ol className="divide-y divide-border text-body">
            {events.map(event => (
              <li key={[event.student_id, event.operation, event.recorded_at, event.actor].join(":")} className="break-words py-3">
                <h3 className="font-semibold text-ink">
                  {labels.get(event.student_id) ?? "Former student " + event.student_id.slice(-8)} · {actions.get(event.operation)}
                </h3>
                <p className="text-body-secondary text-ink-muted">
                  {event.actorName ?? "Staff"} · {event.actor.slice(-8)} ·{" "}
                  <time dateTime={event.recorded_at}>{formatSgStamp(event.recorded_at, {
                    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
                  })}</time>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink-secondary">{event.reason}</p>
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </>
  );
}
