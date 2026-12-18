import Link from "next/link";
import type { Overview } from "../types";

export function OverviewRow({ overview }: { overview: Overview }) {
  return (
    <section
      data-testid="overview-row"
      aria-label="Your business in numbers"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-border bg-divider sm:grid-cols-3 lg:grid-cols-6"
    >
      {overview.map((o) => (
        <Link key={o.label} href={o.href} className="bg-surface px-4 py-3.5 hover:bg-ground">
          <span className="block text-[1.5rem] font-semibold leading-tight tabular-nums text-ink">{o.value ?? "—"}</span>
          <span className="mt-0.5 block text-body-secondary text-ink-secondary">{o.label}</span>
        </Link>
      ))}
    </section>
  );
}
