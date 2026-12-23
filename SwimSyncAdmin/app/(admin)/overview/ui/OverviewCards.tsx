import Link from "next/link";
import { MetricCard } from "@/components/MetricCard";
import { money } from "@/lib/money";
import { familiesBehind } from "../domain/overviewRows";
import type { useOverview } from "../domain/useOverview";

export function OverviewCards({ model }: { model: ReturnType<typeof useOverview> }) {
  const { list, summary } = model;
  if (list.error) return null;
  const value = (key: "owed" | "overdue" | "credit") => (summary ? money(summary[key]) : "—");
  const families = (key: "owed" | "overdue") => {
    const n = summary && familiesBehind(list.page?.rows ?? [], key, summary[key]);
    return n ? `${n} ${n === 1 ? "family" : "families"}` : undefined;
  };
  return (
    <>
      <div data-testid="overview-cards" className="mb-5 grid gap-3 sm:grid-cols-3">
        <MetricCard title="Total owed" value={value("owed")} subtitle={families("owed")} />
        <MetricCard
          title="Overdue"
          value={value("overdue")}
          subtitle={summary && summary.overdue === 0 ? "Nothing overdue" : families("overdue")}
          tone={summary && summary.overdue > 0 ? "danger" : undefined}
        />
        <MetricCard
          title="Credit waiting"
          value={value("credit")}
          subtitle={summary ? (summary.credit > 0 ? "Comes off the next invoice" : "None") : undefined}
        />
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
