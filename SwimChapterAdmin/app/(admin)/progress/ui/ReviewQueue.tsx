import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeading } from "@/components/ui/SectionHeading";
import type { ReviewModel } from "../domain/useReview";
import { Retry } from "./Retry";
import { UpdateCard } from "./UpdateCard";

export function ReviewQueue({ review: r }: { review: ReviewModel }) {
  return (
    <section data-testid="review-queue">
      <SectionHeading className="mb-3" description={r.waiting > 0 ? `${r.waiting} ${r.waiting === 1 ? "update" : "updates"}` : undefined}>
        Waiting for review
      </SectionHeading>

      {r.done && <p role="status" className="mb-3 text-body font-medium text-ink">{r.done}</p>}
      {r.lost.map((name) => (
        <p key={name} role="alert" className="mb-3 text-body text-status-danger-text">
          {name}&apos;s update is no longer waiting. It was already checked, or the coach deleted it.
        </p>
      ))}
      {r.status === "loading" && <p className="text-body text-ink-muted">Loading…</p>}
      {r.status === "failed" && <Retry onRetry={r.reload}>Could not load the updates waiting for review.</Retry>}
      {r.refreshFailed && <Retry onRetry={r.reload}>Could not refresh this list, so it may be out of date.</Retry>}

      {r.status === "ready" && r.cards.length === 0 && !r.refreshFailed && (
        <EmptyState title="Nothing to check." hint="When a coach writes an update, it waits here until you share it with the parent." />
      )}
      <div className="space-y-4">
        {r.cards.map((card) => (
          <UpdateCard
            key={card.id}
            card={card}
            canEdit={r.canEdit}
            busy={r.busy}
            problem={r.problems[card.id]?.message ?? null}
            onType={r.type}
            onForget={r.forget}
            onDecide={r.decide}
          />
        ))}
      </div>
    </section>
  );
}
