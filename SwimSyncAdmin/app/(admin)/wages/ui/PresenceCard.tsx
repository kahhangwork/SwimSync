import { Button } from "@/components/Button";
import { Tag } from "@/components/ui/Tag";
import { formatSgDate } from "@/lib/lessonDates";
import { formatTime } from "@/lib/utils";
import type { PresenceState } from "../domain/usePresence";

const DAY: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };

export function PresenceCard({ p }: { p: PresenceState }) {
  if (p.failed) {
    return (
      <div role="alert" className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
        Could not check which lessons need an answer. <Button variant="ghost" onClick={p.retry}>Retry</Button>
      </div>
    );
  }
  if (p.questions.length === 0) return null;
  const open = p.questions.filter((q) => q.was_there === null).length;
  return (
    <section aria-label="Was the coach there?" className="mb-4 rounded-card border border-border bg-surface">
      <div className="border-b border-divider px-4 py-3">
        <h2 className="text-headline font-semibold text-ink">Was the coach there?</h2>
        <p className="text-body text-ink-secondary">
          {open > 0
            ? `${open} ${open === 1 ? "lesson is" : "lessons are"} waiting for an answer. Pay can't be marked as paid until then.`
            : "Every lesson is answered."}{" "}
          No child came, or it rained. Yes pays the coach.
        </p>
      </div>
      <ul className="divide-y divide-divider">
        {p.questions.map((q) => {
          const lesson = `${formatSgDate(q.session_date, DAY)}, ${formatTime(q.start_time)}, ${q.class_title}`;
          return (
            <li key={q.session_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-body">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{q.coach_name}</span>
                <span className="block text-ink-secondary">{lesson}{q.rained ? ", rained out" : ", no child came"}</span>
              </span>
              <Tag tone={q.was_there === null ? "warning" : "neutral"}>{q.was_there === null ? "Not answered" : q.was_there ? "Was there" : "Was not there"}</Tag>
              {p.canEdit && (
                <span className="flex gap-2">
                  {([true, false] as const).map((there) => (
                    <Button
                      key={String(there)}
                      size="sm"
                      variant="outline"
                      disabled={p.saving || q.was_there === there}
                      aria-label={`${there ? "Yes" : "No"}: ${q.coach_name}, ${lesson}`}
                      onClick={() => p.answer(q, there)}
                    >
                      {there ? "Yes" : "No"}
                    </Button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {p.problem && <p role="alert" className="border-t border-divider px-4 py-3 text-body text-status-danger-text">{p.problem}</p>}
      {p.changed && !p.problem && <p role="status" className="border-t border-divider px-4 py-3 text-body text-ink-secondary">Saved. Press Calculate payroll to update the pay.</p>}
    </section>
  );
}
