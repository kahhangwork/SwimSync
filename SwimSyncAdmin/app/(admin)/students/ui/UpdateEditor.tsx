import { useId } from "react";
import { Button } from "@/components/Button";
import { wordsProblem, type ProgressUpdate } from "../domain/progressTimeline";
import type { Editing, ProgressModel } from "../domain/useProgressTimeline";

export function UpdateEditor({ update, editing, progress: p }: { update: ProgressUpdate; editing: Editing; progress: ProgressModel }) {
  const id = useId();
  const changed = editing.seen.version !== update.version;
  const shared = update.status === "shared";
  const refusal = wordsProblem(editing.words) ?? (shared && editing.words.trim() === update.words ? "Nothing changed yet." : null);
  return (
    <div className="mt-2">
      {changed && (
        <div data-testid="words-now" className="mb-3 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-status-warning-text">
          <p>Someone changed this after you opened it. {shared ? "The parent now sees:" : "The parent doesn't see it now. The latest words:"}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-ink">{update.words}</p>
        </div>
      )}
      <label htmlFor={id} className="block text-label font-medium text-ink-muted">{changed ? "What you typed" : "What the parent will read"}</label>
      <textarea
        id={id}
        rows={4}
        value={editing.words}
        readOnly={p.busy}
        onChange={(e) => p.type(e.target.value)}
        className="mt-1 block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body text-ink read-only:bg-ground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={p.busy || refusal !== null} onClick={() => p.save(update)}>
          {p.busy ? "Saving…" : shared ? "Save" : "Share with parent"}
        </Button>
        <Button size="sm" variant="outline" disabled={p.busy} onClick={p.cancel}>Cancel</Button>
        {refusal && <p className="text-body-secondary text-ink-secondary">{refusal}</p>}
      </div>
    </div>
  );
}
