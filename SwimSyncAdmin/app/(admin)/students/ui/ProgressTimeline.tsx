import { ArrowUp, Check, Flag, MessageCircle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/Button";
import { useProgressTimeline } from "../domain/useProgressTimeline";
import type { TimelineEntry } from "../domain/progressTimeline";
import { UpdateEntry } from "./UpdateEntry";

const LOOK: Record<TimelineEntry["look"], { icon: LucideIcon; box: string }> = {
  update: { icon: MessageCircle, box: "bg-status-info-bg text-status-info-text" },
  grade: { icon: Check, box: "bg-status-success-bg text-status-success-text" },
  up: { icon: ArrowUp, box: "bg-menu text-white" },
  level: { icon: Flag, box: "bg-status-neutral-bg text-status-neutral-text" },
};

function Failed({ children, onRetry }: { children: React.ReactNode; onRetry: () => Promise<void> }) {
  return (
    <p role="alert" className="mb-3 text-status-danger-text">
      {children}{" "}
      <button type="button" className="font-semibold text-primary hover:underline" onClick={() => onRetry()}>Retry</button>
    </p>
  );
}

export function ProgressTimeline({ studentId, readOnly }: { studentId: string; readOnly?: boolean }) {
  const p = useProgressTimeline(studentId);
  return (
    <section data-testid="progress-timeline">
      <h3 className="mb-2 text-label font-semibold uppercase tracking-wide text-ink-muted">Progress</h3>
      {p.status === "loading" && <p className="text-ink-muted">Loading progress…</p>}
      {p.status === "failed" && <Failed onRetry={p.reload}>Could not load progress.</Failed>}
      {p.refreshFailed && <Failed onRetry={p.reload}>Could not refresh progress, so it may be out of date.</Failed>}
      {p.status === "ready" && p.entries.length === 0 && <p className="text-ink-muted">No updates, grades or level changes yet.</p>}
      {p.editing && p.editingGone && (
        <div className="mb-4 rounded-card border border-status-warning-border bg-status-warning-bg p-3 text-status-warning-text">
          <p>This update is no longer here. What you typed:</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-ink">{p.editing.words}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={p.cancel}>Clear</Button>
        </div>
      )}
      <ol>
        {p.entries.map((entry, i) => {
          const { icon: Icon, box } = LOOK[entry.look];
          const last = i === p.entries.length - 1;
          return (
            <li key={entry.key} data-testid={`progress-${entry.look}`} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${box}`}>
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                {!last && <span className="w-0.5 flex-1 bg-border" />}
              </div>
              <div className={`min-w-0 flex-1 pt-1 ${last ? "" : "pb-5"}`}>
                {entry.update ? (
                  <UpdateEntry when={entry.when} update={entry.update} progress={p} readOnly={readOnly} />
                ) : (
                  <p className="text-body-secondary text-ink-secondary">{entry.when}</p>
                )}
                {entry.changes.map((change, n) => (
                  <div key={`${n}:${change.title}`} className={n > 0 ? "mt-1.5" : ""}>
                    <p className="font-semibold text-ink">{change.title}</p>
                    {change.detail && <p className="text-body-secondary text-ink-secondary">{change.detail}</p>}
                  </div>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
