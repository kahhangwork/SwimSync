"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { CALENDAR_VIEWS, type CalendarView } from "@/lib/calendarLessons";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";

const VIEW_LABEL: Record<CalendarView, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  agenda: "List",
};

type Props = {
  view: CalendarView;
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onView: (v: CalendarView) => void;
  locations: readonly string[];
  location: string;
  onLocation: (v: string) => void;
  coaches: readonly { id: string; name: string }[];
  coach: string;
  onCoach: (v: string) => void;
};

const SELECT = "h-9 min-w-0 max-w-[10.5rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:ring-2 focus:ring-primary";

export function CalendarToolbar(p: Props) {
  return (
    <div data-testid="calendar-toolbar" className="mb-3 flex flex-wrap items-center gap-3">
      <Segmented
        label="View"
        value={p.view}
        options={CALENDAR_VIEWS.map((v) => ({ value: v, label: VIEW_LABEL[v] }))}
        onChange={p.onView}
      />
      <div className="flex gap-1">
        <Button variant="secondary" aria-label="Previous" onClick={p.onPrev} className="w-9 px-0">
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        <Button variant="secondary" aria-label="Next" onClick={p.onNext} className="w-9 px-0">
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
      <Button variant="secondary" onClick={p.onToday}>Today</Button>
      <div data-testid="calendar-label" className="whitespace-nowrap text-body font-semibold text-ink">{p.label}</div>
      <div className="flex min-w-0 gap-2 min-[1100px]:ml-auto">
        <select aria-label="Location" value={p.location} onChange={(e) => p.onLocation(e.target.value)} className={SELECT}>
          <option value="">All locations</option>
          {p.locations.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <select aria-label="Coach" value={p.coach} onChange={(e) => p.onCoach(e.target.value)} className={SELECT}>
          <option value="">All coaches</option>
          {p.coaches.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
