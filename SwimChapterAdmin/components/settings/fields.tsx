import { useId } from "react";
import { cn } from "@/lib/utils";

export const FIELD =
  "h-9 rounded-control border border-border-strong bg-surface px-3 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary disabled:bg-status-neutral-bg disabled:text-ink-muted";

export function SettingsCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-surface">
      {title && <h2 className="border-b border-divider px-4 py-3 text-headline font-semibold text-ink">{title}</h2>}
      <div className="divide-y divide-divider">{children}</div>
    </section>
  );
}

export function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3.5">
      <div>
        <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
        {hint && <p className="text-body-secondary text-ink-muted">{hint}</p>}
      </div>
      <div className="flex items-center gap-2 text-body text-ink-secondary">{children(id)}</div>
    </div>
  );
}

export function Switch({ id, checked, onChange, disabled }: { id: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50",
        checked ? "bg-primary" : "bg-border-strong"
      )}
    >
      <span aria-hidden className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-surface transition-[left]", checked ? "left-[1.375rem]" : "left-0.5")} />
    </button>
  );
}

export function NumberField({
  id,
  value,
  onChange,
  ...rest
}: { id: string; value: number | null; onChange: (next: number | null) => void } & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "min" | "max" | "step" | "placeholder" | "disabled" | "aria-label"
>) {
  const read = (e: React.SyntheticEvent<HTMLInputElement>) => {
    const { validity, value: typed } = e.currentTarget;
    onChange(validity.badInput ? NaN : typed === "" ? null : Number(typed));
  };
  return (
    <input
      id={id}
      type="number"
      value={value === null || Number.isNaN(value) ? "" : value}
      onInput={read}
      onChange={read}
      className={cn(FIELD, "w-24")}
      {...rest}
    />
  );
}

export function Example({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p data-testid="settings-example" className="rounded-card border border-status-info-border bg-status-info-bg px-4 py-3 text-body text-status-info-text">
      {children}
    </p>
  );
}
