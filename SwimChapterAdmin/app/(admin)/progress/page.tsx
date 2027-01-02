"use client";

import { PageHeader } from "@/components/PageHeader";
import { useOverdue } from "./domain/useOverdue";
import { useReview } from "./domain/useReview";
import { OverdueList } from "./ui/OverdueList";
import { ReviewQueue } from "./ui/ReviewQueue";

export default function ProgressPage() {
  const review = useReview();
  const overdue = useOverdue();

  return (
    <div>
      <PageHeader title="Progress updates" />
      <ReviewQueue review={review} />
      <OverdueList state={overdue.state} onRetry={overdue.reload} />
    </div>
  );
}
