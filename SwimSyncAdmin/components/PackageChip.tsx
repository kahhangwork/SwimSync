import type { CoverageLabel } from "@/lib/packageCoverage";

export function PackageChip({
  coverage,
  title,
}: {
  coverage: CoverageLabel | undefined;
  title?: string;
}) {
  if (!coverage) return null;

  if (coverage.coverage === "ad_hoc") {
    return (
      <span
        className="inline-flex items-center rounded-tag border border-status-neutral-border bg-status-neutral-bg px-1.5 py-0.5 text-label font-medium text-status-neutral-text"
        title={
          title ??
          "Billed per lesson by invoice — no prepaid package covers this child's class"
        }
      >
        Ad-hoc
      </span>
    );
  }

  const n = coverage.lessonsRemaining ?? 0;
  const label = coverage.coverage === "mixed" ? "Mixed" : "Package";
  return (
    <span
      className="inline-flex items-center rounded-tag border border-status-success-border bg-status-success-bg px-1.5 py-0.5 text-label font-medium text-status-success-text"
      title={
        title ??
        (coverage.coverage === "mixed"
          ? "Covers some of this child's classes; others bill per lesson. "
          : "") +
          "Prepaid lessons this child can use — a shared package counts for every sibling, a one-child package for its own child only — counting attended-but-uninvoiced lessons"
      }
    >
      {label} · {n} left
    </span>
  );
}
