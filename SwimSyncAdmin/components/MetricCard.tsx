import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE = { danger: "text-status-danger-text", info: "text-status-info-text" };

interface Props {
  title: string;
  value: number | string;
  icon?: LucideIcon;
  subtitle?: string;
  tone?: "danger" | "info";
}

export function MetricCard({ title, value, icon: Icon, subtitle, tone }: Props) {
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-body font-medium text-ink-secondary">{title}</p>
        {Icon && <Icon className="h-4 w-4 text-ink-muted" aria-hidden />}
      </div>
      <p className={cn("text-[1.75rem] font-semibold leading-tight tabular-nums", tone ? TONE[tone] : "text-ink")}>{value}</p>
      {subtitle && <p className="mt-1 text-label font-normal text-ink-muted">{subtitle}</p>}
    </div>
  );
}
