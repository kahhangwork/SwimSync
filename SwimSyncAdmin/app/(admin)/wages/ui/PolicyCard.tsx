import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { InfoTip } from "@/components/ui/InfoTip";

export function PolicyCard({
  busy,
  rainPays,
  setRainPays,
  runDay,
  setRunDay,
  updateTenant,
}: {
  busy: boolean;
  rainPays: boolean;
  setRainPays: (v: boolean) => void;
  runDay: number;
  setRunDay: (v: number) => void;
  updateTenant: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const { perms } = usePermissions();
  const disabled = busy || !can(perms, "wages", "edit");
  return (
    <div className="mb-6 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center mb-3">
        <h2 className="text-headline font-semibold text-ink">Policy</h2>
        <InfoTip about="lesson pay" text="You can override a single session. Expand a payout to see cover and shadow lessons." />
      </div>
      <p className="mb-3 text-body text-ink-secondary">
        Coaches earn pay when anyone attends. They earn no pay if everyone is absent or the coach cancels.
      </p>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-body text-ink-secondary">
          <input
            disabled={disabled}
            type="checkbox"
            checked={rainPays}
            onChange={async (e) => {
              setRainPays(e.target.checked);
              await updateTenant({ rain_pays_coach: e.target.checked });
            }}
          />
          Pay coaches for lessons cancelled by rain
        </label>
        <label className="flex items-center gap-2 text-body text-ink-secondary">
          Pay coaches on day
          <input
            disabled={disabled}
            type="number"
            min={1}
            max={28}
            value={runDay}
            onChange={(e) => setRunDay(Number(e.target.value))}
            onBlur={async () => {
              const v = Math.min(28, Math.max(1, Math.trunc(runDay)));
              if (disabled) return;
              setRunDay(v);
              await updateTenant({ wage_run_day: v });
            }}
            className="w-16 rounded-control border border-border-strong px-2 py-1"
          />
          of the month
        </label>
      </div>
      <p className="mt-3 text-label text-ink-muted">
        Substitutes and shadow coaches earn their own rates. The replaced coach receives no pay for that lesson.
      </p>
    </div>
  );
}
