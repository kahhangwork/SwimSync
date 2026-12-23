import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LessonCard } from "@/components/calendar/LessonCard";
import type { CalendarLesson } from "@/lib/calendarLessons";

const BASE: CalendarLesson = {
  key: "c1|2026-08-19",
  classId: "c1",
  date: "2026-08-19",
  sessionId: null,
  start: "10:00",
  end: "11:00",
  startMin: 600,
  endMin: 660,
  title: "Mon Beginners",
  location: "Clementi",
  colourKey: "rose",
  capacity: 6,
  enrolled: 4,
  guests: 1,
  mainCoach: { id: "coachA", name: "Coach A", isCover: false },
  subName: null,
  shadowNames: [],
  progress: "upcoming",
  marked: 0,
  offPattern: false,
  holidayName: null,
  cancellationReason: null,
  students: [],
};

describe("LessonCard", () => {
  it("a day card shows the name, time, coach and the 4+1/6 count", () => {
    render(<LessonCard lesson={BASE} />);
    expect(screen.getByText("Mon Beginners")).toBeTruthy();
    expect(screen.getByText("Coach A")).toBeTruthy();
    expect(screen.getByTestId("lesson-count").textContent).toBe("4+1/6");
    expect(screen.getByText("10:00 AM")).toBeTruthy();
  });

  it("fades a cancelled lesson and labels it", () => {
    render(<LessonCard lesson={{ ...BASE, progress: "cancelled", cancellationReason: "Pool closed" }} />);
    expect(screen.getByTestId("lesson-card").className).toContain("opacity-50");
    expect(screen.getByText("Cancelled")).toBeTruthy();
  });

  it("flags a full class in Warning with FULL, counting guests toward capacity (never red — Red Means Stuck)", () => {
    render(<LessonCard lesson={{ ...BASE, enrolled: 5, guests: 1 }} />);
    expect(screen.getByTestId("lesson-count").className).toContain("text-status-warning-text");
    expect(screen.getByTestId("lesson-count").textContent).toBe("5+1/6 FULL");
  });

  it("Space shows a month lesson's details without scrolling the page, and Enter opens it", () => {
    const onPin = vi.fn(), onOpen = vi.fn();
    render(<LessonCard lesson={BASE} layout="compact" onPin={onPin} onOpen={onOpen} />);
    const chip = screen.getByTestId("lesson-chip");
    expect(fireEvent.keyDown(chip, { key: " " })).toBe(false);
    expect(onPin).toHaveBeenCalledWith(BASE, { clientX: 0, clientY: 0 });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(chip, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith(BASE);
  });

  it("names the substitute with (Sub)", () => {
    render(<LessonCard lesson={{ ...BASE, mainCoach: { id: "coachB", name: "Coach B", isCover: true }, subName: "Coach B" }} />);
    expect(screen.getByText("Coach B")).toBeTruthy();
    expect(screen.getByText("(Sub)")).toBeTruthy();
  });

  it("uses the class colour, neutral grey when unset", () => {
    const { unmount } = render(<LessonCard lesson={BASE} />);
    expect(screen.getByTestId("lesson-card").className).toContain("bg-rose-100");
    unmount();
    render(<LessonCard lesson={{ ...BASE, colourKey: null }} />);
    expect(screen.getByTestId("lesson-card").className).toContain("bg-gray-100");
  });

  it.each(["grid", "stack"] as const)("a %s card says To mark, or a tick once marked", (layout) => {
    const { rerender } = render(<LessonCard lesson={{ ...BASE, progress: "unmarked" }} layout={layout} />);
    expect(screen.getByText("To mark")).toBeTruthy();
    rerender(<LessonCard lesson={{ ...BASE, progress: "complete" }} layout={layout} />);
    expect(screen.getByRole("img", { name: "Marked" })).toBeTruthy();
    rerender(<LessonCard lesson={BASE} layout={layout} />);
    expect(screen.queryByText("To mark")).toBeNull();
  });

  it("a week card never clamps the class name, and leaves places to the details", () => {
    render(<LessonCard lesson={BASE} layout="stack" />);
    expect(screen.getByTestId("lesson-title").className).not.toMatch(/truncate|line-clamp/);
    expect(screen.queryByTestId("lesson-count")).toBeNull();
  });

  it("marks partial lessons and fades a holiday", () => {
    const { unmount } = render(<LessonCard lesson={{ ...BASE, progress: "partial", marked: 2 }} />);
    expect(screen.getByText("2/5 marked")).toBeTruthy();
    unmount();
    render(<LessonCard lesson={{ ...BASE, progress: "holiday" }} />);
    expect(screen.getByText("Holiday")).toBeTruthy();
    expect(screen.getByTestId("lesson-card").className).toContain("opacity-50");
  });

  it("double-click and Enter open; single click pins", () => {
    const onOpen = vi.fn();
    const onPin = vi.fn();
    render(<LessonCard lesson={BASE} onOpen={onOpen} onPin={onPin} />);
    const card = screen.getByTestId("lesson-card");
    fireEvent.click(card);
    expect(onPin).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.dblClick(card);
    expect(onOpen).toHaveBeenCalledWith(BASE);
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("a month chip shows the class name only", () => {
    render(<LessonCard lesson={BASE} layout="compact" />);
    expect(screen.getByTestId("lesson-chip").textContent).toBe("Mon Beginners");
  });
});
