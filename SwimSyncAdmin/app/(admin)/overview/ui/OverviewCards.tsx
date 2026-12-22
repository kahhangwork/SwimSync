import Link from "next/link";
import { MetricCard } from "@/components/MetricCard";
import { money } from "@/lib/money";
import type { useOverview } from "../domain/useOverview";

export function OverviewCards({ model }: { model: ReturnType<typeof useOverview> }) {
  const { list, summary } = model;
  if (list.error) return null;
  return (
    <>
      <div data-testid="overview-cards" className="mb-5 grid gap-3 sm:grid-cols-2">
        <MetricCard
          title="Total owed"
          value={summary ? money(summary.owed) : "—"}
          subtitle={summary ? (summary.overdue > 0 ? `${money(summary.overdue)} overdue` : "Nothing overdue") : undefined}
        />
        <MetricCard title="Credit waiting" value={summary ? money(summary.credit) : "—"} />
      </div>
      {summary && summary.unlinked > 0 && (
        <p className="mb-4 text-body text-ink-secondary">
          <Link href="/students" className="text-primary hover:underline">
            {summary.unlinked === 1
              ? "1 child has no parent account, so they are not listed here."
              : `${summary.unlinked} children have no parent account, so they are not listed here.`}
          </Link>
        </p>
      )}
    </>
  );
}
