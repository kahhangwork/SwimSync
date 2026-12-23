import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { controlledTableSort } from "@/components/Table";
import type { AttendanceRecord } from "../types";
import { AttendanceTable } from "./AttendanceTable";

it("uses the session cover and ordered shadows and forwards sort and make-up actions", () => {
  const row: AttendanceRecord = {
    id: "mark", lesson_session_id: "session", session_date: "2026-11-23", status: "absent",
    student_id: "student", student_name: "Pat", class_id: "class", class_title: "Freestyle",
    main_coach_id: "cover", coach_name: "Lee", is_cover: true,
    shadow_coach_ids: ["second", "first"], shadow_coach_names: ["Zoe", "Alex"],
  };
  const openMakeup = vi.fn();
  const change = vi.fn();
  render(<AttendanceTable visible={[row]} loading={false} loadError={null} anyFilter={false}
    covMap={new Map()} classColour={() => null} canBookMakeup={() => true} openMakeup={openMakeup}
    sort={controlledTableSort({ key: "session_date", dir: "desc" }, change)} />);
  screen.getByText("Lee");
  screen.getByText("Cover");
  screen.getByText("+ Zoe (shadow)");
  fireEvent.click(screen.getByRole("button", { name: /more shadow coaches for Pat/ }));
  screen.getByText("+ Alex (shadow)");
  fireEvent.click(screen.getByRole("button", { name: "Coach" }));
  expect(change).toHaveBeenCalledWith({ key: "coach_name", dir: "asc" });
  fireEvent.click(screen.getByRole("button", { name: "Book make-up" }));
  expect(openMakeup).toHaveBeenCalledWith(row);
});

it("shows a matching shadow even when the lesson has no main coach", () => {
  const row: AttendanceRecord = {
    id: "mark", lesson_session_id: "session", session_date: "2026-11-23", status: "present",
    student_id: "student", student_name: "Pat", class_id: "class", class_title: "Freestyle",
    main_coach_id: null, coach_name: null, is_cover: false,
    shadow_coach_ids: ["shadow"], shadow_coach_names: ["Alex"],
  };
  render(<AttendanceTable visible={[row]} loading={false} loadError={null} anyFilter
    covMap={new Map()} classColour={() => null} canBookMakeup={() => false} openMakeup={vi.fn()}
    sort={controlledTableSort({ key: "session_date", dir: "desc" }, vi.fn())} />);
  screen.getByText("+ Alex (shadow)");
});

function show(over: Partial<React.ComponentProps<typeof AttendanceTable>> = {}) {
  return render(<AttendanceTable visible={[]} loading={false} loadError={null} anyFilter={false}
    covMap={new Map()} classColour={() => undefined} canBookMakeup={() => false} openMakeup={vi.fn()}
    sort={controlledTableSort({ key: "session_date", dir: "desc" }, vi.fn())} {...over} />);
}

it("the student and class cells read as before and gain initials and the class colour", () => {
  const row: AttendanceRecord = {
    id: "mark", lesson_session_id: "session", session_date: "2026-11-23", status: "present",
    student_id: "student", student_name: "Emma Tan", class_id: "class", class_title: "Freestyle",
    main_coach_id: null, coach_name: null, is_cover: false, shadow_coach_ids: [], shadow_coach_names: [],
  };
  const { container } = show({ visible: [row], classColour: id => (id === "class" ? "rose" : null) });
  const cells = [...container.querySelectorAll("tbody td")];
  expect(cells.map(cell => cell.textContent)).toEqual(["Emma Tan", "Freestyle", "—", "23 Nov 2026", "Present", "—"]);
  expect(cells[0].querySelector("[data-initials]")!.getAttribute("data-initials")).toBe("ET");
  expect(cells[1].querySelector(".bg-rose-500")).toBeTruthy();
});

it("no records yet, no matches, a failed load and loading each say their own thing", () => {
  const { container, unmount } = show();
  expect(container.textContent).toBe("No records found.");
  expect(container.querySelector("svg")).toBeTruthy();
  unmount();
  for (const [over, words] of [
    [{ anyFilter: true }, "No records match these filters."],
    [{ loadError: "offline" }, "Could not load the records — see the error above."],
    [{ loading: true }, "Loading…"],
  ] as const) {
    const view = show(over);
    screen.getByRole("cell", { name: words });
    expect(screen.queryByText("No records found.")).toBeNull();
    view.unmount();
  }
});
