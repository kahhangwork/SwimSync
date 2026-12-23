import type { CalendarHoliday, CalendarLesson } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { cn } from "@/lib/utils";
import { LessonCard, type LessonHandlers } from "./LessonCard";

type Props = LessonHandlers & {
  days: readonly string[];
  lessons: readonly CalendarLesson[];
  holidays: readonly CalendarHoliday[];
  today: string;
  selectedKey: string | null;
  onDayClick: (date: string) => void;
};

export function WeekColumns({ days, lessons, holidays, today, selectedKey, onDayClick, ...handlers }: Props) {
  return (
    <div data-testid="week-scroll" className="overflow-x-auto rounded-card border border-border bg-surface">
      <div className="grid min-w-[826px] grid-cols-7">
        {days.map((date) => {
          const isToday = date === today;
          const holiday = holidays.find((h) => h.holiday_date === date);
          return (
            <div
              key={date}
              data-testid="day-column"
              data-date={date}
              className={cn("min-h-[25rem] min-w-0 border-r border-divider px-1.5 pb-2.5 last:border-r-0", isToday && "bg-status-info-bg")}
            >
              <h2 className="-mx-1.5 mb-2 border-b border-border px-2.5 py-2 text-label">
                <button
                  type="button"
                  onClick={() => onDayClick(date)}
                  className={cn("hover:underline", isToday ? "font-semibold text-primary" : "font-medium text-ink-muted")}
                >
                  {formatSgDate(date, { weekday: "short" })} {Number(date.slice(8, 10))}
                  {isToday && ", today"}
                </button>
              </h2>
              {holiday && (
                <p className="mb-1.5 rounded-control bg-status-neutral-bg px-2 py-1.5 text-label text-status-neutral-text">{holiday.name}</p>
              )}
              <div className="space-y-1.5">
                {lessons
                  .filter((l) => l.date === date)
                  .map((l) => (
                    <LessonCard key={l.key} lesson={l} layout="stack" selected={selectedKey === l.key} {...handlers} />
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
