import { cn } from "@/lib/utils";

type Props<V extends string> = {
  label: string;
  value: V;
  options: readonly { value: V; label: React.ReactNode; testId?: string }[];
  onChange: (value: V) => void;
};

export function Segmented<V extends string>({ label, value, options, onChange }: Props<V>) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-control border border-border-strong bg-surface p-0.5 text-body">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          data-testid={o.testId}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-[1.875rem] rounded-tag px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            value === o.value ? "bg-selected font-semibold text-ink" : "font-medium text-ink-secondary hover:bg-ground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
