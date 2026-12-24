import { Button } from "@/components/Button";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { cn } from "@/lib/utils";
import type { useTermChange } from "../domain/useTermChange";

const LONG = { day: "numeric", month: "short", year: "numeric" } as const;

const intoView = (box: HTMLDivElement | null) => box?.scrollIntoView?.({ block: "center" });

export function TermChange<T>({ label, noun, now, suffix, ownerId, change, value, show, afterSave, longLabel, readOnly, children }: {
  label: string;
  noun: string;
  now: string;
  suffix?: string;
  ownerId: string;
  change: ReturnType<typeof useTermChange<T>> | null;
  value: T | null;
  show: (value: T) => string;
  afterSave?: string;
  longLabel?: boolean;
  readOnly?: boolean;
  children?: React.ReactNode;
}) {
  const id = `${noun.replace(" ", "-")}-from`;
  const saved = change?.saved;
  return (
    <section aria-label={label} className="py-3">
      <div className="flex items-center gap-3">
        <p className={cn("text-body font-medium", longLabel ? "min-w-0 flex-1 text-ink" : "w-16 text-ink-secondary")}>{label}</p>
        <p className={cn("text-body text-ink", !longLabel && "min-w-0 flex-1 truncate")}>{change?.today ? show(change.today.value) : now}{suffix}</p>
        {change && !readOnly && !change.isOpen && (
          <Button size="sm" variant="outline" aria-label={`Change ${noun}`} onClick={() => change.open(ownerId)}>Change</Button>
        )}
      </div>
      {change?.coming && (
        <p className="mt-1 text-label text-ink-secondary">
          Changes to {show(change.coming.value)} on {formatSgDate(change.coming.from, LONG)}.
        </p>
      )}
      {change?.unchecked && (
        <p className="mt-1 text-label text-ink-secondary">Could not check for a coming change. Reload the page to try again.</p>
      )}
      {saved && (
        <p role="status" className="mt-1 text-label text-status-success-text">
          Saved: {show(saved.value)} from {formatSgDate(saved.from, LONG)}
          {saved.until ? ` to ${formatSgDate(saved.until, LONG)}` : ""}.{afterSave && ` ${afterSave}`}
        </p>
      )}
      {change?.isOpen && (
        <div ref={intoView} className="mt-3 space-y-3 rounded-card border border-border bg-ground p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {children}
            <div>
              <label htmlFor={id} className="mb-1.5 block text-body font-medium text-ink-secondary">Starting from</label>
              <input
                id={id}
                type="date"
                max={todayInSg()}
                value={change.from}
                disabled={change.saving}
                onChange={(e) => change.setFrom(e.target.value)}
                className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
          {change.loading && <p className="text-label text-ink-muted">Loading…</p>}
          {change.was && change.from && (
            <p className="text-label text-ink-secondary">
              On {formatSgDate(change.from, LONG)} it is {show(change.was.value)}.{" "}
              {change.next
                ? `Your change covers lessons from that day until ${formatSgDate(change.next.from, LONG)}, when it becomes ${show(change.next.value)}.`
                : "Your change covers every lesson from that day on. Earlier lessons stay as they are."}
            </p>
          )}
          {change.error && (
            <p role="alert" className="rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">{change.error}</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={change.saving} onClick={change.close}>Cancel</Button>
            <Button
              size="sm"
              disabled={change.saving || !change.was || value === null || value === change.was.value}
              onClick={() => value !== null && change.submit(value)}
            >
              {change.saving ? "Saving…" : `Save ${noun}`}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
