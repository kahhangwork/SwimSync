import { cn } from "@/lib/utils";

type Props = { value: number; max: number; tone?: "primary" | "soft" | "ink"; thick?: boolean; solidShare?: number };

export function Bar({ value, max, tone = "primary", thick, solidShare }: Props) {
  const filled = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const split = solidShare !== undefined;
  return (
    <div aria-hidden data-testid="bar" className={cn("overflow-hidden rounded-tag bg-selected", thick ? "h-[1.125rem]" : "h-3")}>
      <div
        className={cn("h-full", tone === "primary" && (split ? "bg-primary/25" : "bg-primary"), tone === "soft" && "bg-primary/50", tone === "ink" && "bg-ink")}
        style={{ width: `${filled}%` }}
      >
        {split && <div className="h-full bg-primary" style={{ width: `${solidShare * 100}%` }} />}
      </div>
    </div>
  );
}
