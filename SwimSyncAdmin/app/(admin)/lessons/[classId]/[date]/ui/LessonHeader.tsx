
import { PageHeader } from "@/components/PageHeader";
import { colourFor } from "@/lib/classColours";
import { formatSgDate } from "@/lib/lessonDates";
import { formatTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { ClassInfo } from "../types";

export function LessonHeader({ date, cls }: { date: string; cls: ClassInfo }) {
  const colour = colourFor(cls.colour);

  return (
    <PageHeader
      back={{
        href: `/calendar?view=day&date=${date}`,
        label: `Calendar · ${formatSgDate(date, { weekday: "short", day: "numeric", month: "short" })}`,
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className={cn("inline-block h-3 w-3 rounded-full", colour.dot)} />
          {cls.title}
        </span>
      }
      subtitle={`${formatSgDate(date, { weekday: "short" })} ${formatSgDate(date, { day: "numeric", month: "short", year: "numeric" })}, ${formatTime(cls.start_time)} – ${formatTime(cls.end_time)} · ${cls.location_name}`}
      related={{ href: "/classes", label: "Classes page" }}
    />
  );
}
