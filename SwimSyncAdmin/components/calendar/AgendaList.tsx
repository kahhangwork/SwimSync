"use client";

import { useMemo } from "react";
import type { CalendarHoliday, CalendarLesson } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { ClassName } from "@/components/ui/ClassName";
import { Meter } from "@/components/ui/Meter";
import { ParentInformed } from "@/components/ui/ParentInformed";
import { Tag } from "@/components/ui/Tag";
import { cn, formatTime } from "@/lib/utils";
import { isDimmed, lessonEvents, LessonCount, LessonState } from "./LessonCard";
import { statusGlyph } from "./LessonTooltip";

type Props = {
  days: readonly string[];
  lessons: readonly CalendarLesson[];
  holidays: readonly CalendarHoliday[];
  today: string;
  selectedKey: string | null;
  onOpen: (lesson: CalendarLesson) => void;
  onHover: (lesson: CalendarLesson | null, e: React.MouseEvent) => void;
  onPin: (lesson: CalendarLesson, at: { clientX: number; clientY: number }) => void;
};

export function AgendaList({ days, lessons, holidays, today, selectedKey, onOpen, onHover, onPin }: Props) {
  const byDate = useMemo(() => {
    const m = new Map<string, CalendarLesson[]>();
    for (const l of lessons) {
      const list = m.get(l.date);
      if (list) list.push(l);
      else m.set(l.date, [l]);
    }
    return m;
  }, [lessons]);

  const shown = days.filter((date) => byDate.has(date) || holidays.some((h) => h.holiday_date === date));
  if (shown.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      {shown.map((date) => {
        const holiday = holidays.find((h) => h.holiday_date === date);
        return (
          <section key={date} className="grid grid-cols-[4.75rem_minmax(0,1fr)] border-b border-border last:border-b-0">
            <h2 className={cn("border-r border-divider px-2 py-3 text-center text-label font-normal text-ink-muted", date === today && "bg-status-info-bg")}>
              <span className={cn("block text-headline", date === today ? "text-primary" : "text-ink")}>{Number(date.slice(8, 10))}</span>
              {formatSgDate(date, { weekday: "short" })} {formatSgDate(date, { month: "short" })}
            </h2>
            <div className="divide-y divide-divider">
              {holiday && <p className="px-4 py-3 text-body text-ink-muted">{holiday.name}</p>}
              {(byDate.get(date) ?? []).map((l) => (
                <div
                  key={l.key}
                  {...lessonEvents(l, { onOpen, onHover, onPin })}
                  data-testid="lesson-card"
                  className={cn(
                    "grid cursor-pointer grid-cols-1 items-center gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_9.5rem_6.5rem]",
                    isDimmed(l) && "opacity-50",
                    selectedKey === l.key && "ring-2 ring-inset ring-primary"
                  )}
                >
                  <div className="min-w-0">
                    <div className="break-words text-body font-medium text-ink"><ClassName title={l.title} colour={l.colourKey} /></div>
                    <div className="ml-4 text-label font-normal text-ink-muted">
                      {formatTime(l.start)} to {formatTime(l.end)} · {l.mainCoach.name}
                      {l.mainCoach.isCover && " (Sub)"}
                      {l.shadowNames.length > 0 && ` · Shadow: ${l.shadowNames.join(", ")}`} · {l.location}
                      {l.offPattern && " · Extra"}
                    </div>
                  </div>
                  <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-body-secondary text-ink-secondary">
                    {l.students.map((s) => {
                      const g = statusGlyph(s);
                      return (
                        <li key={s.id} className="flex items-center gap-1">
                          <span role="img" aria-label={g.label} title={g.label} className={cn("font-semibold", g.className)}>{g.glyph}</span>
                          {s.name}
                          {s.kind !== "enrolled" && <Tag tone="info" className="px-1 py-0">{s.kind === "trial" ? "trial" : "make-up"}</Tag>}
                          {s.informedAt && <ParentInformed receivedAt={s.informedAt} className="px-1 py-0" />}
                        </li>
                      );
                    })}
                  </ul>
                  <span className="whitespace-nowrap text-body text-ink-secondary">
                    <Meter value={l.enrolled + l.guests} max={l.capacity} label={<LessonCount lesson={l} />} />
                  </span>
                  <span className="text-body-secondary text-ink-secondary lg:text-right">
                    {l.progress === "complete" ? <Tag tone="success">Marked</Tag> : l.progress === "upcoming" ? <Tag tone="neutral">Upcoming</Tag> : <LessonState lesson={l} />}
                  </span>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
