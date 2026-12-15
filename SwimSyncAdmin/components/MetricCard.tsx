import { LucideIcon } from "lucide-react";

interface Props {
  title: string;
  value: number | string;
  icon: LucideIcon;
  subtitle?: string;
}

export function MetricCard({ title, value, icon: Icon, subtitle }: Props) {
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-body font-medium text-ink-secondary">{title}</p>
        <Icon className="h-4 w-4 text-ink-muted" aria-hidden />
      </div>
      <p className="text-[1.75rem] font-semibold leading-tight tabular-nums text-ink">{value}</p>
      {subtitle && <p className="mt-1 text-label font-normal text-ink-muted">{subtitle}</p>}
    </div>
  );
}
