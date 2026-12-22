import Link from "next/link";
import { ArrowRight, CheckCircle, Circle, CircleAlert } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import { cn } from "@/lib/utils";
import { setupProgress } from "../domain/setupSteps";
import type { SetupStep } from "../types";

function StatusIcon({ status }: Pick<SetupStep, "status">) {
  const size = "h-5 w-5 shrink-0";
  if (status === "done") return <CheckCircle role="img" aria-label="Done" className={cn(size, "text-status-success-text")} />;
  if (status === "todo") return <Circle role="img" aria-label="Not done" className={cn(size, "text-ink-muted")} />;
  if (status === "failed") return <CircleAlert aria-hidden className={cn(size, "text-status-danger-text")} />;
  return <span aria-hidden className={size} />;
}

export function SetupSteps({ steps }: { steps: SetupStep[] | null }) {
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
            </div>
            {s.href && (
              <Link
                href={s.href}
                aria-label={`Open ${s.title}`}
                className="inline-flex shrink-0 items-center gap-1 text-body font-medium text-primary hover:underline"
              >
                Open <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
