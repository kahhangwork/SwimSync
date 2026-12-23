"use client";

import { useMemo } from "react";
import { layoutLanes, type CalendarLesson } from "@/lib/calendarLessons";
import { cn, formatTime } from "@/lib/utils";
import { LessonCard } from "./LessonCard";

export const ROW_PX = 48;
export const GUTTER_PX = 76;

type Props = {
  days: readonly string[];
  lessons: readonly CalendarLesson[];
  today: string;
  laneMinPx: number;
  dayMinPx: number;
  selectedKey: string | null;
  onOpen: (lesson: CalendarLesson) => void;
  onHover: (lesson: CalendarLesson | null, e: React.MouseEvent) => void;
  onPin: (lesson: CalendarLesson, at: { clientX: number; clientY: number }) => void;
};

function dayFlex(width: number): React.CSSProperties {
  return { flex: `1 0 ${width}px` };
}

export function TimeGrid({
  days,
  lessons,
  today,
  laneMinPx,
  dayMinPx,
  selectedKey,
  onOpen,
  onHover,
  onPin,
}: Props) {
  const axis = useMemo(() => ({
    startMin: Math.floor(Math.min(...lessons.map((l) => l.startMin)) / 60) * 60,
    endMin: Math.ceil(Math.max(...lessons.map((l) => l.endMin)) / 60) * 60,
  }), [lessons]);
  const rows = (axis.endMin - axis.startMin) / 30;
  const gridHeight = rows * ROW_PX;
  const hours = Array.from({ length: Math.ceil(rows / 2) }, (_, i) => axis.startMin + i * 60);

  const columns = useMemo(() => {
    return days.map((date) => {
      const dayLessons = lessons.filter((l) => l.date === date);
      const lanes = layoutLanes(dayLessons);
      let maxLanes = 1;
      for (const p of lanes.values()) maxLanes = Math.max(maxLanes, p.lanes);
      const width = Math.max(dayMinPx, maxLanes * laneMinPx);
      return { date, dayLessons, lanes, width };
    });
  }, [days, lessons, laneMinPx, dayMinPx]);

  const totalWidth = GUTTER_PX + columns.reduce((s, c) => s + c.width, 0);

  return (
    <div
      data-testid="time-grid-scroll"
      className="relative max-h-[calc(100vh-190px)] overflow-auto rounded-card border border-border bg-surface"
    >
      <div style={{ width: totalWidth, minWidth: "100%" }}>
        <div className="flex" style={{ height: gridHeight }}>
          <div
            data-testid="time-gutter"
            className="sticky left-0 z-10 shrink-0 border-r border-border bg-surface"
            style={{ width: GUTTER_PX }}
          >
            {hours.map((min) => (
              <div key={min} className="pr-2.5 pt-0.5 text-right text-label font-normal leading-none text-ink-muted" style={{ height: ROW_PX * 2 }}>
                {formatTime(`${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`)}
              </div>
            ))}
          </div>

          {columns.map((c) => (
            <div
              key={c.date}
              data-testid="day-column"
              data-date={c.date}
              className={cn("relative border-r border-border", days.length > 1 && c.date === today && "bg-status-info-bg")}
              style={dayFlex(c.width)}
            >
              {hours.map((min, i) => (
                <div key={min} className="absolute left-0 right-0 border-t border-border" style={{ top: i * ROW_PX * 2 }} />
              ))}
              {c.dayLessons.map((l) => {
                const p = c.lanes.get(l.key) ?? { lane: 0, lanes: 1 };
                const lanePct = 100 / p.lanes;
                const top = ((l.startMin - axis.startMin) / 30) * ROW_PX;
                const height = Math.max(ROW_PX * 0.9, ((l.endMin - l.startMin) / 30) * ROW_PX - 4);
                return (
                  <LessonCard
                    key={l.key}
                    lesson={l}
                    selected={selectedKey === l.key}
                    onOpen={onOpen}
                    onHover={onHover}
                    onPin={onPin}
                    className="absolute"
                    style={{
                      top: top + 2,
                      height,
                      left: `calc(${p.lane * lanePct}% + 2px)`,
                      width: `calc(${lanePct}% - 4px)`,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
