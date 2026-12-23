import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE = { danger: "text-status-danger-text", info: "text-status-info-text" };

interface Props {
  title: string;
  value: number | string;
  icon?: LucideIcon;
  subtitle?: string;
  tone?: "danger" | "info";
  pressed?: boolean;
  onClick?: () => void;
}

const CARD = "rounded-card border border-border bg-surface p-4";

export function MetricCard({ title, value, icon: Icon, subtitle, tone, pressed, onClick }: Props) {
  const body = (
    <>
      <span className="mb-2 flex items-center justify-between">
        <span className="text-body font-medium text-ink-secondary">{title}</span>
        {Icon && <Icon className="h-4 w-4 text-ink-muted" aria-hidden />}
      </span>{" "}
      <span className={cn("block text-[1.75rem] font-semibold leading-tight tabular-nums", tone ? TONE[tone] : "text-ink")}>{value}</span>{" "}
      {subtitle && <span className="mt-1 block text-label font-normal text-ink-muted">{subtitle}</span>}
    </>
  );
  if (!onClick) return <div className={CARD}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(CARD, "text-left hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", pressed && "border-primary ring-1 ring-primary")}
    >
      {body}
    </button>
  );
}
