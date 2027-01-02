import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { CalendarLesson } from "@/lib/calendarLessons";
import { AgendaList } from "./AgendaList";
import { CalendarToolbar } from "./CalendarToolbar";
import { LessonTooltip } from "./LessonTooltip";
import { MonthGrid } from "./MonthGrid";
import { TimeGrid } from "./TimeGrid";
import { WeekColumns } from "./WeekColumns";

const DAYS = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
const HOLIDAYS = [{ holiday_date: "2026-12-25", name: "Christmas Day" }];

const lesson = (over: Partial<CalendarLesson> = {}): CalendarLesson => ({
  key: "c1|2026-12-27", classId: "c1", date: "2026-12-27", sessionId: null, start: "10:00", end: "10:30", startMin: 600, endMin: 630,
  title: "Sunday Water Confidence Class A", location: "Clementi", colourKey: "teal", capacity: 6, enrolled: 1, guests: 1,
  mainCoach: { id: "k", name: "Coach Mei", isCover: true }, subName: "Coach Mei", shadowNames: [], progress: "upcoming", marked: 0,
  offPattern: false, holidayName: null, cancellationReason: null,
  students: [
    { id: "s1", name: "Noah Lim", kind: "enrolled", status: "present", informedAt: null },
    { id: "s2", name: "Ella Chan", kind: "makeup", status: null, informedAt: "2026-12-26T01:15:00Z" },
  ],
  ...over,
});

const shared = { holidays: HOLIDAYS, today: "2026-12-23", selectedKey: null, onOpen: vi.fn(), onHover: vi.fn(), onPin: vi.fn() };

describe("calendar views", () => {
  it("week has seven columns, puts each lesson and holiday under its day, and opens a day", () => {
    const onDayClick = vi.fn();
    render(<WeekColumns days={DAYS} lessons={[lesson()]} onDayClick={onDayClick} {...shared} />);
    const columns = screen.getAllByTestId("day-column");
    expect(columns).toHaveLength(7);
    expect(within(columns[6]).getByText("Sunday Water Confidence Class A")).toBeTruthy();
    expect(within(columns[4]).getByText("Christmas Day")).toBeTruthy();
    fireEvent.click(within(columns[2]).getByRole("button", { name: "Wed 23, today" }));
    expect(onDayClick).toHaveBeenCalledWith("2026-12-23");
  });

  it("list shows only days with lessons or a holiday, with every child and make-up", () => {
    render(<AgendaList days={DAYS} lessons={[lesson()]} {...shared} />);
    expect(screen.getAllByRole("heading")).toHaveLength(2);
    const row = screen.getByTestId("lesson-card");
    expect(row.textContent).toContain("Noah Lim");
    expect(row.textContent).toContain("Ella Chan");
    expect(row.textContent).toContain("make-up");
    expect(within(row).getAllByText("Parent informed").map((tag) => tag.closest("li")!.textContent)).toEqual([expect.stringContaining("Ella Chan")]);
    expect(row.textContent).toContain("Coach Mei (Sub)");
    expect(within(row).getByTestId("lesson-count").textContent).toBe("1+1/6");
  });

  it("a lesson's details label the child whose parent informed the school", () => {
    render(<LessonTooltip lesson={lesson()} x={0} y={0} pinned />);
    const labels = within(screen.getByTestId("lesson-tooltip")).getAllByText("Parent informed");
    expect(labels.map((tag) => tag.parentElement!.textContent)).toEqual([expect.stringContaining("Ella Chan")]);
  });

  it("month shows three names, then how many more", () => {
    const four = [1, 2, 3, 4].map((n) => lesson({ key: `${n}`, title: `Class ${n}` }));
    const onDayOpen = vi.fn();
    render(<MonthGrid anchor="2026-12-23" lessons={four} onDayOpen={onDayOpen} {...shared} />);
    expect(screen.getAllByTestId("lesson-chip")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "+1 more" }));
    expect(onDayOpen).toHaveBeenCalledWith("2026-12-27");
  });

  it("month leaves out a week with no day of that month", () => {
    render(<MonthGrid anchor="2026-12-23" lessons={[]} onDayOpen={vi.fn()} {...shared} />);
    const cells = screen.getAllByTestId("month-cell").map((c) => c.getAttribute("data-date"));
    expect(cells).toHaveLength(35);
    expect([cells[0], cells[34]]).toEqual(["2026-11-30", "2027-01-03"]);
  });

  it("day runs from the first lesson's hour to the last one's", () => {
    render(<TimeGrid days={["2026-12-27"]} lessons={[lesson({ start: "08:45", startMin: 525, endMin: 570 }), lesson({ key: "b", startMin: 720, endMin: 750 })]}
      laneMinPx={280} dayMinPx={480} {...shared} />);
    expect([...screen.getByTestId("time-gutter").children].map((c) => c.textContent)).toEqual(["8:00 AM", "9:00 AM", "10:00 AM", "11:00 AM", "12:00 PM"]);
  });

  it("the List button keeps the agenda address", () => {
    const onView = vi.fn();
    render(
      <CalendarToolbar view="day" label="Wed" onPrev={vi.fn()} onNext={vi.fn()} onToday={vi.fn()} onView={onView}
        locations={[]} location="" onLocation={vi.fn()} coaches={[]} coach="" onCoach={vi.fn()} />
    );
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(onView).toHaveBeenCalledWith("agenda");
  });
});
