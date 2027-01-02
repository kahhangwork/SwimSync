"use client";

import { useMemo } from "react";
import { type CalendarHoliday, type CalendarLesson } from "@/lib/calendarLessons";
import { monthDates } from "./monthDates";
import { cn } from "@/lib/utils";
import { LessonCard } from "./LessonCard";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_CHIPS = 3;

type Props = {
  anchor: string;
  lessons: readonly CalendarLesson[];
  holidays: readonly CalendarHoliday[];
  today: string;
  selectedKey: string | null;
  onOpen: (lesson: CalendarLesson) => void;
  onHover: (lesson: CalendarLesson | null, e: React.MouseEvent) => void;
  onPin: (lesson: CalendarLesson, at: { clientX: number; clientY: number }) => void;
  onDayOpen: (date: string) => void;
};

export function MonthGrid({ anchor, lessons, holidays, today, selectedKey, onOpen, onHover, onPin, onDayOpen }: Props) {
  const month = anchor.slice(0, 7);
  const dates = useMemo(() => monthDates(anchor), [anchor]);
  const byDate = useMemo(() => {
    const m = new Map<string, CalendarLesson[]>();
    for (const l of lessons) {
      const list = m.get(l.date);
      if (list) list.push(l);
      else m.set(l.date, [l]);
    }
    return m;
  }, [lessons]);

  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <div className="min-w-[840px]">
        <div className="grid grid-cols-7 border-b border-border text-label font-medium text-ink-muted">
          {DOW.map((d) => (
            <div key={d} className="px-2 py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {dates.map((date) => {
            const inMonth = date.slice(0, 7) === month;
            const list = byDate.get(date) ?? [];
            const holiday = holidays.find((h) => h.holiday_date === date);
            const extra = list.length - MAX_CHIPS;
            return (
              <div
                key={date}
                data-testid="month-cell"
                data-date={date}
                className={cn(
                  "min-h-[104px] min-w-0 border-b border-r border-divider p-1",
                  !inMonth && "bg-ground text-ink-muted"
                )}
              >
                <button
                  type="button"
                  onClick={() => onDayOpen(date)}
                  className={cn(
                    "mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-label font-semibold hover:bg-selected",
                    date === today && "bg-primary text-white hover:bg-primary-hover"
                  )}
                  title="Open this day"
                >
                  {Number(date.slice(8, 10))}
                </button>
                <div className={cn("space-y-1", !inMonth && "opacity-60")}>
                  {holiday && (
                    <p className="rounded-control bg-status-neutral-bg px-1.5 py-0.5 text-label font-normal text-status-neutral-text">{holiday.name}</p>
                  )}
                  {list.slice(0, MAX_CHIPS).map((l) => (
                    <LessonCard
                      key={l.key}
                      lesson={l}
                      layout="compact"
                      selected={selectedKey === l.key}
                      onOpen={onOpen}
                      onHover={onHover}
                      onPin={onPin}
                    />
                  ))}
                  {extra > 0 && (
                    <button
                      type="button"
                      onClick={() => onDayOpen(date)}
                      className="px-1 text-label font-medium text-primary hover:underline"
                    >
                      +{extra} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
