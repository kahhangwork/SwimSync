
import { Button } from "@/components/Button";
import { InfoTip } from "@/components/ui/InfoTip";
import type { KeyboardEvent } from "react";
import type { LowSettingsState } from "../domain/useLowSettings";

const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.currentTarget.blur();
};

export function LowSettingsCard({ low, readOnly }: { low: LowSettingsState; readOnly?: boolean }) {
  const editable = !readOnly && low.loaded;
  return (
    <div className="mt-6 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center">
        <h2 className="text-headline font-semibold text-ink">When is a package running low?</h2>
        <InfoTip about="renewal thresholds" text="Families appear on Students for renewal when either threshold is reached." />
      </div>
      {low.loadError ? (
        <div role="alert" className="mt-2 text-body text-status-danger-text">
          {low.loadError} <Button variant="ghost" onClick={low.retry}>Retry</Button>
        </div>
      ) : (
        <label className="mt-3 flex flex-wrap items-center gap-1.5 text-body text-ink-secondary">
          <input
            value={low.threshold}
            onChange={editable ? (e) => low.setThreshold(e.target.value) : undefined}
            onBlur={editable ? low.commitThreshold : undefined}
            onKeyDown={blurOnEnter}
            inputMode="numeric"
            disabled={!editable}
            className="w-14 rounded-control border border-border-strong px-2 py-1.5 text-center text-body"
            aria-label="Low-package threshold in lessons"
          />
          lessons or fewer left, or expires within
          <input
            value={low.expiryDays}
            onChange={editable ? (e) => low.setExpiryDays(e.target.value) : undefined}
            onBlur={editable ? low.commitExpiryDays : undefined}
            onKeyDown={blurOnEnter}
            inputMode="numeric"
            disabled={!editable}
            className="w-14 rounded-control border border-border-strong px-2 py-1.5 text-center text-body"
            aria-label="Expiry warning window in days"
          />
          days.
        </label>
      )}
      {low.saveError ? <p className="mt-2 text-label text-status-danger-text">{low.saveError}</p> : null}
    </div>
  );
}
