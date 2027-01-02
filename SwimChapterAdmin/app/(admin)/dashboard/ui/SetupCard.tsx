import { setupProgress } from "@/app/(admin)/settings/setup/domain/setupSteps";
import type { SetupStep } from "@/app/(admin)/settings/setup/types";
import { ActionLink } from "./ActionLink";

export function SetupCard({ steps }: { steps: SetupStep[] | null }) {
  if (!steps) return null;
  const { done, total, left, unchecked } = setupProgress(steps);
  if (left.length === 0 && unchecked.length === 0) return null;
  return (
    <section data-testid="setup-card" className="flex items-center gap-3 rounded-card border border-border bg-surface p-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-headline font-semibold text-ink">Setup: {done} of {total} done</h2>
        {left.length > 0 && <p className="mt-0.5 text-body-secondary text-ink-secondary">Left to do: {left.join(", ")}</p>}
        {unchecked.length > 0 && (
          <p role="alert" className="mt-0.5 text-body-secondary text-status-danger-text">
            Could not check: {unchecked.join(", ")}. Reload to try again.
          </p>
        )}
      </div>
      <ActionLink href="/settings/setup">Finish setup</ActionLink>
    </section>
  );
}
