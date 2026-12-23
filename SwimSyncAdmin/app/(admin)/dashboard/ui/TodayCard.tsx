import { countText } from "../domain/todayLessons";
import { dayLabel, type TodayState } from "../domain/useToday";
import { CardHead } from "./CardHead";
import { TodayBoard } from "./TodayBoard";

export function TodayCard({ today }: Pick<TodayState, "today">) {
  return (
    <section data-testid="today-card" className="rounded-card border border-border bg-surface">
      <CardHead
        title="Today at the pool"
        note={today.status === "ready" && today.count.lessons > 0 ? countText(today.count) : undefined}
        link={{ href: "/calendar", label: "Open calendar" }}
      />
      {today.status === "loading" && <p className="p-4 text-body text-ink-muted">Loading…</p>}
      {today.status === "failed" && (
        <p role="alert" className="p-4 text-body text-status-danger-text">Could not load today&rsquo;s lessons. Reload to try again.</p>
      )}
      {today.status === "ready" && today.lanes.length === 0 && (
        <p className="p-4 text-body text-ink-secondary">No lessons today.
          {today.next && ` The next ones are on ${dayLabel(today.next.date)}: ${countText(today.next)}.`}
        </p>
      )}
      {today.status === "ready" && today.lanes.length > 0 && <TodayBoard {...today} />}
    </section>
  );
}
