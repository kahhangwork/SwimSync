import Link from "next/link";
import { Check, Circle, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Tag";
import { cn } from "@/lib/utils";
import { setupProgress } from "../domain/setupSteps";
import type { SetupChecklist } from "../domain/useSetup";
import type { SetupStep } from "../types";

function StatusIcon({ status }: Pick<SetupStep, "status">) {
  const size = "h-5 w-5 shrink-0";
  if (status === "done") return <Check role="img" aria-label="Done" strokeWidth={3} className={cn(size, "rounded-full bg-primary p-1 text-white")} />;
  if (status === "todo") return <Circle role="img" aria-label="Not done" className={cn(size, "text-ink-muted")} />;
  if (status === "failed") return <CircleAlert aria-hidden className={cn(size, "text-status-danger-text")} />;
  return <span aria-hidden className={size} />;
}

export function SetupSteps({ steps, saving, problem, skip }: SetupChecklist) {
  if (!steps) return <p className="text-body text-ink-muted">Checking…</p>;
  const { done, total, unchecked } = setupProgress(steps);
  return (
    <section data-testid="setup-steps" className="rounded-card border border-border bg-surface">
      <h2 className="border-b border-divider px-4 py-3 text-headline font-semibold text-ink">
        {done} of {total} done
      </h2>
      {unchecked.length > 0 && (
        <p role="alert" className="border-b border-divider px-4 py-3 text-body text-status-danger-text">
          Could not check: {unchecked.join(", ")}. Reload to try again.
        </p>
      )}
      <ol className="divide-y divide-divider">
        {steps.map((s) => (
          <li key={s.key} data-testid={`setup-${s.key}`} className="flex items-center gap-3 px-4 py-3">
            <StatusIcon status={s.status} />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-ink">
                {s.title}
                {s.optional && <Tag tone="neutral" className="ml-2">Optional</Tag>}
              </p>
              {s.detail && (
                <p className={cn("text-body-secondary", s.status === "failed" ? "text-status-danger-text" : "text-ink-secondary")}>
                  {s.detail}
                </p>
              )}
              {problem === s.key && <p role="alert" className="text-body-secondary text-status-danger-text">Not saved. Try again.</p>}
            </div>
            {skip && s.optional && (s.status === "todo" || s.status === "notUsed") && (
              <Button
                variant="link"
                disabled={saving !== null}
                aria-label={s.status === "todo" ? `We don't use this: ${s.title}` : `Undo: ${s.title}`}
                onClick={() => skip(s.key, s.status === "todo")}
              >
                {saving === s.key ? "Saving…" : s.status === "todo" ? "We don't use this" : "Undo"}
              </Button>
            )}
            {s.href && (
              <Link
                href={s.href}
                aria-label={`${s.status === "todo" ? "Finish" : "View"} ${s.title}`}
                className="inline-flex h-[1.875rem] shrink-0 items-center rounded-control border border-border-strong bg-surface px-2.5 text-label font-semibold text-ink hover:bg-ground"
              >
                {s.status === "todo" ? "Finish" : "View"}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
