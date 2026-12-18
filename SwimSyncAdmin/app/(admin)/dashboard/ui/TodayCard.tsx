import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import type { TodayState } from "../domain/useToday";
import { CardHead } from "./CardHead";

export function TodayCard({ today, dateLabel }: Pick<TodayState, "today" | "dateLabel">) {
  return (
    <section data-testid="today-card" className="flex flex-col rounded-card border border-border bg-surface">
      <CardHead title="Today" note={dateLabel} />
      {today.status === "loading" && <p className="p-4 text-body text-ink-muted">Loading…</p>}
      {today.status === "failed" && (
        <p role="alert" className="p-4 text-body text-status-danger-text">Could not load today&rsquo;s lessons. Reload to try again.</p>
      )}
      {today.status === "ready" && today.shown.length === 0 && (
        <p className="p-4 text-body text-ink-secondary">No lessons today.</p>
      )}
      {today.status === "ready" && today.shown.length > 0 && (
        <ul className="divide-y divide-divider">
          {today.shown.map((l) => (
            <li key={l.key}>
              <Link href={l.href} className="block px-4 py-2.5 hover:bg-ground">
                <span className="flex items-start justify-between gap-2">
                  <span className="text-body font-semibold text-ink">{l.title}</span>
                  <Tag tone={l.tone} className="shrink-0">{l.status}</Tag>
                </span>
                <span className="block text-body-secondary text-ink-secondary">{l.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href="/calendar"
        className="mt-auto inline-flex items-center gap-1 border-t border-divider px-4 py-2.5 text-body font-medium text-primary hover:underline"
      >
        {today.status === "ready" && today.more > 0 ? `${today.more} more in Calendar` : "Calendar"}
        <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </section>
  );
}
