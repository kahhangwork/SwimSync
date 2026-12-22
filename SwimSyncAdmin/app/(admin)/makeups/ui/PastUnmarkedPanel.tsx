import { ClassName } from "@/components/ui/ClassName";
import { Person } from "@/components/ui/Person";
import { formatSgDate } from "@/lib/lessonDates";
import type { MakeupsState } from "../domain/useMakeups";

export function PastUnmarkedPanel(p: { m: MakeupsState }) {
  return (
    <>
      {p.m.past.length > 0 && (
        <div className="mb-6 rounded-card border border-status-danger-border bg-status-danger-bg p-4">
          <p className="text-body font-semibold text-status-danger-text">
            {p.m.past.length} make-up{p.m.past.length === 1 ? "" : "s"} still need marking
          </p>
          <p className="mt-0.5 mb-3 text-label text-status-danger-text">
            These lessons have passed and the coach hasn&apos;t recorded them.
            The billing month stays open until they do — mark them in the coach
            app, or cancel the booking if the child never came.
          </p>
          <ul className="space-y-1">
            {p.m.past.map((b) => (
              <li key={b.id} className="flex items-center gap-3 text-label text-ink">
                <span className="font-semibold"><Person name={b.student_name} /></span>
                <span className="text-ink-muted">
                  <ClassName title={b.class_title} colour={b.class_colour} /> · {formatSgDate(b.session_date)}
                </span>
                <button
                  onClick={() => p.m.handleCancel(b.id)}
                  className="ml-auto rounded-control border border-border-strong px-2 py-0.5 font-semibold text-ink-secondary hover:bg-surface"
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
