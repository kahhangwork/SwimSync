
import { PageHeader } from "@/components/PageHeader";

export function LessonLoading() {
  return (
    <div>
      <PageHeader title="Lesson" />
      <p className="text-body text-ink-muted">Loading…</p>
    </div>
  );
}

export function LessonLoadError({ loadError }: { loadError: string | null }) {
  return (
    <div>
      <PageHeader title="Lesson" back={{ href: "/calendar", label: "Back to Calendar" }} />
      <div className="rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">{loadError ?? "Not found."}</div>
    </div>
  );
}
