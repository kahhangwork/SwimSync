import Link from "next/link";
import { Person } from "@/components/ui/Person";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Tag } from "@/components/ui/Tag";
import { dayLabel, lateLabel } from "../domain/progressRows";
import type { OverdueState } from "../types";
import { Retry } from "./Retry";

export function OverdueList({ state, onRetry }: { state: OverdueState; onRetry: () => Promise<void> }) {
  const total = state.status === "ready" ? state.total : 0;
  return (
    <section data-testid="overdue-updates" className="mt-8">
      <SectionHeading className="mb-3" description={total > 0 ? `${total} ${total === 1 ? "child" : "children"}` : undefined}>Overdue</SectionHeading>

      {state.status === "loading" && <p className="text-body text-ink-muted">Loading…</p>}
      {state.status === "failed" && <Retry onRetry={onRetry}>Could not load the overdue updates.</Retry>}
      {state.status === "off" && (
        <p className="text-body text-ink-secondary">
          The update schedule is off, so nothing becomes overdue.{" "}
          <Link href="/settings/progress" className="text-primary underline">Open Update schedule</Link>
        </p>
      )}
      {state.status === "ready" && total === 0 && <p className="text-body text-ink-secondary">Nobody is overdue.</p>}
      {state.status === "ready" && (
        <div className="space-y-4">
          {state.coaches.map((group) => (
            <section key={group.key} aria-label={group.coach} className="rounded-card border border-border bg-surface">
              <h3 className="flex items-baseline justify-between gap-4 border-b border-divider px-4 py-3 text-body font-semibold text-ink">
                {group.coach}
                <span className="text-body-secondary font-normal text-ink-secondary">{group.rows.length} overdue</span>
              </h3>
              <ul className="divide-y divide-divider">
                {group.rows.map((row) => (
                  <li key={row.student_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                    <span className="min-w-0 text-body font-medium text-ink"><Person name={row.student_name} /></span>
                    <span className="flex items-center gap-3 text-body text-ink-secondary">
                      {row.last_update_on ? `Last update ${dayLabel(row.last_update_on)}` : "No update yet"}
                      <Tag tone="warning">{lateLabel(row.days_late)}</Tag>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
