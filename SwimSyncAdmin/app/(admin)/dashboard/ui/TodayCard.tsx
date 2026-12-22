import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { TodayState } from "../domain/useToday";
import { CardHead } from "./CardHead";
import { TodayBoard } from "./TodayBoard";

export function TodayCard({ today, dateLabel }: TodayState) {
  return (
    <section data-testid="today-card" className="flex flex-col rounded-card border border-border bg-surface">
      <CardHead title="Today at the pool" note={dateLabel} />
      {today.status === "loading" && <p className="p-4 text-body text-ink-muted">Loading…</p>}
      {today.status === "failed" && (
        <p role="alert" className="p-4 text-body text-status-danger-text">Could not load today&rsquo;s lessons. Reload to try again.</p>
      )}
      {today.status === "ready" && today.lanes.length === 0 && (
        <p className="p-4 text-body text-ink-secondary">No lessons today.</p>
      )}
      {today.status === "ready" && today.lanes.length > 0 && <TodayBoard {...today} />}
      <Link
        href="/calendar"
        className="inline-flex items-center gap-1 border-t border-divider px-4 py-2.5 text-body font-medium text-primary hover:underline"
      >
        Calendar <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </section>
  );
}
