
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
      <PageHeader title="Lesson" />
      <div className="rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">{loadError ?? "Not found."}</div>
      <Link href="/calendar" className="mt-3 inline-flex items-center gap-1 text-body text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Calendar
      </Link>
    </div>
  );
}
