"use client";

import { Tag } from "@/components/ui/Tag";
import { cn, formatTime } from "@/lib/utils";
import { colourFor } from "@/lib/classColours";
import { formatCount, isFull, type CalendarLesson } from "@/lib/calendarLessons";

export type LessonHandlers = {
  onOpen?: (lesson: CalendarLesson) => void;
  onHover?: (lesson: CalendarLesson | null, e: React.MouseEvent) => void;
  onPin?: (lesson: CalendarLesson, at: { clientX: number; clientY: number }) => void;
};

export type LessonCardProps = LessonHandlers & {
  lesson: CalendarLesson;
  layout?: "grid" | "stack" | "compact";
  selected?: boolean;
  className?: string;
  style?: React.CSSProperties;
};

export function lessonEvents(lesson: CalendarLesson, { onOpen, onHover, onPin }: LessonHandlers) {
  return {
    role: "button",
    tabIndex: 0,
    "data-lesson-key": lesson.key,
    onDoubleClick: () => onOpen?.(lesson),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter") onOpen?.(lesson);
      if (e.key !== " ") return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      onPin?.(lesson, { clientX: box.left, clientY: box.bottom });
    },
    onClick: (e: React.MouseEvent) => onPin?.(lesson, e),
    onMouseEnter: (e: React.MouseEvent) => onHover?.(lesson, e),
    onMouseLeave: (e: React.MouseEvent) => onHover?.(null, e),
  };
}

export const isDimmed = (lesson: CalendarLesson) =>
  lesson.progress === "holiday" || lesson.progress === "cancelled";

export function LessonState({ lesson }: { lesson: CalendarLesson }) {
  switch (lesson.progress) {
    case "complete":
      return <span role="img" aria-label="Marked" className="font-semibold">✓</span>;
    case "partial":
      return <Tag tone="warning" className="px-1 py-0">{lesson.marked}/{lesson.enrolled + lesson.guests} marked</Tag>;
    case "unmarked":
      return <Tag tone="danger" className="px-1 py-0">To mark</Tag>;
    case "holiday":
      return <span className="font-semibold">Holiday</span>;
    case "cancelled":
      return <span className="font-semibold">Cancelled</span>;
    default:
      return null;
  }
}

export function LessonCount({ lesson }: { lesson: CalendarLesson }) {
  const full = isFull(lesson.enrolled, lesson.guests, lesson.capacity);
  return (
    <span data-testid="lesson-count" className={cn("shrink-0 tabular-nums", full && "font-semibold text-status-warning-text")}>
      {formatCount(lesson.enrolled, lesson.guests, lesson.capacity)}
      {full && " FULL"}
    </span>
  );
}

export function LessonCard({
  lesson,
  layout = "grid",
  selected = false,
  onOpen,
  onHover,
  onPin,
  className,
  style,
}: LessonCardProps) {
  const compact = layout === "compact";
  const extra = lesson.offPattern && <span className="shrink-0 font-semibold">Extra</span>;

  return (
    <div
      {...lessonEvents(lesson, { onOpen, onHover, onPin })}
      data-testid={compact ? "lesson-chip" : "lesson-card"}
      className={cn(
        "cursor-pointer select-none break-words rounded-control text-label font-normal leading-snug hover:ring-1 hover:ring-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        colourFor(lesson.colourKey).card,
        layout === "grid" && "flex flex-col overflow-hidden px-2.5 py-1",
        layout === "stack" && "px-2 py-1.5",
        compact && "px-1.5 py-0.5",
        isDimmed(lesson) && "opacity-50",
        selected && "ring-2 ring-primary",
        className
      )}
      style={style}
    >
      <div
        data-testid="lesson-title"
        className={cn(
          "font-semibold",
          layout === "grid" && "shrink-0 truncate text-body-secondary leading-snug",
          layout === "stack" && "text-body-secondary leading-snug",
          compact && "line-clamp-3"
        )}
      >
        {lesson.title}
      </div>
      {layout === "stack" && (
        <div>
          {formatTime(lesson.start)} · {lesson.mainCoach.name.replace(/^Coach /, "")} {extra} <LessonState lesson={lesson} />
        </div>
      )}
      {layout === "grid" && (
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          <span className="shrink-0">{formatTime(lesson.start)}</span>
          <span aria-hidden>·</span>
          <span className="truncate">{lesson.mainCoach.name}</span>
          {lesson.mainCoach.isCover && <span className="shrink-0 font-semibold">(Sub)</span>}
          <span aria-hidden>·</span>
          <LessonCount lesson={lesson} />
          {extra}
          <span className="shrink-0"><LessonState lesson={lesson} /></span>
        </div>
      )}
    </div>
  );
}
