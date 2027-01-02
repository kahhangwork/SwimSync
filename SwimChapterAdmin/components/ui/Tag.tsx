import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "warning" | "danger" | "success";

const TONE: Record<Tone, string> = {
  neutral: "bg-status-neutral-bg text-status-neutral-text border-status-neutral-border",
  info: "bg-status-info-bg text-status-info-text border-status-info-border",
  warning: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
  danger: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
  success: "bg-status-success-bg text-status-success-text border-status-success-border",
};

const BASE = "inline-flex items-center rounded-tag border px-1.5 py-0.5 text-label font-medium";

export function Tag({ tone, className, children, ...rest }: { tone: Tone } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cn(BASE, TONE[tone], className)} {...rest}>
      {children}
    </span>
  );
}
