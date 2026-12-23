import Link from "next/link";
import { lessonHref } from "@/components/calendar/LessonTooltip";
import { PastBookings } from "@/components/PastBookings";
import type { MakeupsState } from "../domain/useMakeups";

export function PastUnmarkedPanel({ m }: { m: MakeupsState }) {
  return (
    <PastBookings
      testId="makeups-past"
      title={m.past.length === 1 ? "1 make-up still needs marking" : `${m.past.length} make-ups still need marking`}
      text="The month can't be billed until these are marked. If the child never came, cancel the booking."
      rows={m.past}
      cancelling={m.cancelling}
      onCancel={m.handleCancel}
      action={(b) => b.class_id && (
        <Link
          href={lessonHref({ classId: b.class_id, date: b.session_date })}
          aria-label={`Mark ${b.student_name}`}
          className="inline-flex h-[1.875rem] items-center rounded-control border border-border-strong bg-surface px-3 text-label font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Mark
        </Link>
      )}
    />
  );
}
