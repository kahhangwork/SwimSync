import { EmptyState } from "@/components/ui/EmptyState";
import { InfoTip } from "@/components/ui/InfoTip";
import { CalendarToolbar } from "@/components/calendar/CalendarToolbar";
import { TimeGrid } from "@/components/calendar/TimeGrid";
import { WeekColumns } from "@/components/calendar/WeekColumns";
import { MonthGrid } from "@/components/calendar/MonthGrid";
import { AgendaList } from "@/components/calendar/AgendaList";
import { LessonTooltip } from "@/components/calendar/LessonTooltip";
import { shiftAnchor } from "@/lib/calendarLessons";
import { todayInSg } from "@/lib/lessonDates";
import type { CalendarState } from "../domain/useCalendar";

export function CalendarBody(c: CalendarState) {
  const { view, anchor, location, coach, setParams } = c;
  const holidays = c.data?.holidays ?? [];
  const nothingOn = !c.loading && !c.error && !!c.data?.classes.length && c.allLessons.length === 0;
  const dayHoliday = holidays.find((h) => h.holiday_date === anchor);

  return (
    <>
      <CalendarToolbar
        view={view}
        label={c.label}
        onPrev={() => setParams({ date: shiftAnchor(view, anchor, -1) })}
        onNext={() => setParams({ date: shiftAnchor(view, anchor, 1) })}
        onToday={() => setParams({ date: todayInSg() })}
        onView={(v) => setParams({ view: v })}
        locations={c.locations}
        location={location}
        onLocation={(v) => setParams({ location: v })}
        coaches={c.data?.coachOptions ?? []}
        coach={coach}
        onCoach={(v) => setParams({ coach: v })}
      />

      {c.error && (
        <div className="mb-3 flex items-center justify-between rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
          <span>Could not load the calendar: {c.error}</span>
          <button type="button" className="font-medium underline" onClick={c.reload}>
            Retry
          </button>
        </div>
      )}

      {!c.loading && !c.error && c.data && c.data.classes.length === 0 && (
        <EmptyState title="No classes yet" hint="Create one on the Classes page and its lessons appear here." />
      )}

      {!c.loading && !c.error && c.data && c.data.classes.length > 0 && c.lessons.length === 0 && c.allLessons.length > 0 && (
        <div className="mb-3 rounded-card bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
          No lessons {location ? `at ${location}` : ""} {coach ? "for that coach" : ""} in {view === "agenda" ? "these 7 days" : `this ${view}`}.
          {" "}
          <button type="button" className="font-medium underline" onClick={() => setParams({ location: "", coach: "" })}>
            Clear filters
          </button>
        </div>
      )}

      {nothingOn && (view === "day" || view === "agenda") && (
        <EmptyState title={view === "day" ? "No lessons on this day" : "No lessons in these 7 days"} hint={view === "day" ? dayHoliday?.name : undefined} />
      )}
      {view === "day" && c.lessons.length > 0 && (
        <TimeGrid
          key={anchor}
          days={c.days}
          lessons={c.lessons}
          today={c.today}
          laneMinPx={280}
          dayMinPx={480}
          selectedKey={c.pinned?.lesson.key ?? null}
          onOpen={c.onOpen}
          onHover={c.onHover}
          onPin={c.onPin}
        />
      )}
      {view === "week" && (
        <WeekColumns
          days={c.days}
          lessons={c.lessons}
          holidays={holidays}
          today={c.today}
          selectedKey={c.pinned?.lesson.key ?? null}
          onOpen={c.onOpen}
          onHover={c.onHover}
          onPin={c.onPin}
          onDayClick={(date) => setParams({ view: "day", date })}
        />
      )}
      {view === "month" && (
        <MonthGrid
          anchor={anchor}
          lessons={c.lessons}
          holidays={holidays}
          today={c.today}
          selectedKey={c.pinned?.lesson.key ?? null}
          onOpen={c.onOpen}
          onHover={c.onHover}
          onPin={c.onPin}
          onDayOpen={(date) => setParams({ view: "day", date })}
        />
      )}
      {view === "agenda" && (
        <AgendaList
          days={c.days}
          lessons={c.lessons}
          holidays={holidays}
          today={c.today}
          selectedKey={c.pinned?.lesson.key ?? null}
          onOpen={c.onOpen}
          onHover={c.onHover}
          onPin={c.onPin}
        />
      )}

      {c.tooltip && (
        <LessonTooltip
          lesson={c.tooltip.lesson}
          x={c.tooltip.x}
          y={c.tooltip.y}
          pinned={c.pinned !== null}
          onClose={c.clearPin}
        />
      )}

      <p className="mt-2 text-label font-normal text-ink-muted">
        <span role="status">{c.summary}</span>
        <InfoTip about="calendar symbols" text="Point at or click a lesson for its details. Double-click to open it. 4+1/6 means four enrolled, one guest and six places. (Sub) means substitute. Faded means cancelled or a public holiday." />
      </p>
    </>
  );
}
