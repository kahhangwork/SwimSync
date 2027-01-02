import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/ui/Segmented";
import { Toolbar } from "@/components/ui/Toolbar";
import { shiftAnchor, type DateRange } from "@/lib/calendarLessons";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import type { LessonsMode, SetParams } from "../domain/useLessons";

const ARROW = "inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-strong bg-surface text-ink-secondary hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const SELECT = "h-9 max-w-[12rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary";

type Props = {
  mode: LessonsMode;
  anchor: string;
  range: DateRange;
  backlogCount: number | null;
  heldUp: string;
  location: string;
  coach: string;
  locations: string[];
  coachOptions: { id: string; name: string }[];
  setParams: SetParams;
  bumpFloor: () => void;
};

export function LessonsToolbar({
  mode, anchor, range, backlogCount, heldUp, location, coach, locations, coachOptions, setParams, bumpFloor,
}: Props) {
  const filters = (
    <>
      <select aria-label="Location" value={location} onChange={(e) => setParams({ location: e.target.value })} className={SELECT}>
        <option value="">All locations</option>
        {locations.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
      <select aria-label="Coach" value={coach} onChange={(e) => setParams({ coach: e.target.value })} className={SELECT}>
        <option value="">All coaches</option>
        {coachOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </>
  );
  return (
    <Toolbar end={filters}>
      <Segmented<LessonsMode>
        label="Lessons shown"
        value={mode}
        options={[
          { value: "needs", label: `Need marking${backlogCount ? ` (${backlogCount})` : ""}`, testId: "needs-marking-toggle" },
          { value: "week", label: "Whole week" },
        ]}
        onChange={(next) => {
          if (next === "needs") bumpFloor();
          setParams({ mode: next });
        }}
      />
      {mode === "week" && (
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous" onClick={() => setParams({ date: shiftAnchor("week", anchor, -1) })} className={ARROW}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Next" onClick={() => setParams({ date: shiftAnchor("week", anchor, 1) })} className={ARROW}>
            <ChevronRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setParams({ date: todayInSg() })} className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            Today
          </button>
          <span data-testid="lessons-label" className="ml-2 font-semibold text-ink">
            {formatSgDate(range.from, { day: "numeric", month: "short" })} – {formatSgDate(range.to, { day: "numeric", month: "short", year: "numeric" })}
          </span>
        </div>
      )}
      {mode === "needs" && heldUp && <span className="text-body text-ink-secondary">These hold up {heldUp} billing</span>}
    </Toolbar>
  );
}
