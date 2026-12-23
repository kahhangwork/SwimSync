import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { TrialsState } from "../domain/useTrials";
import { UpcomingTable } from "./UpcomingTable";

const upcoming = Array.from({ length: 51 }, (_, i) => ({
  id: "booking-" + i, student_id: "student-" + i, student_name: "Child " + i,
  class_id: "class-" + i, class_title: "Lesson " + i,
  session_date: i === 50 ? "2027-01-10" : "2027-01-03", marked: i === 50,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const cancelOnlyRow = () => {
  fireEvent.click(screen.getByRole("button", { name: /^More actions for Child/ }));
  click("Cancel");
};

function setup(rows: object[] = upcoming, flags = {}, canBook = true) {
  const handleCancel = vi.fn();
  const setBookOpen = vi.fn();
  const t = { upcoming: rows, loading: false, loadFailed: false, handleCancel, setBookOpen,
    cancelling: false, cancelError: null, coverageError: false,
    covMap: new Map([["student-50", { coverage: "ad_hoc" }]]), ...flags } as unknown as TrialsState;
  const { container } = render(<UpcomingTable t={t} canBook={canBook} />);
  return { handleCancel, setBookOpen, container };
}

it("pages by lesson date and targets the correct booking when searching across pages", () => {
  const { handleCancel, setBookOpen } = setup();
  expect(screen.queryByText("Child 50")).toBeNull();
  click("Next");
  expect(screen.getByText("Child 50")).toBeTruthy();
  expect(screen.getByText("Ad-hoc")).toBeTruthy();
  cancelOnlyRow();
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
  fireEvent.change(screen.getByLabelText("Search trials"), { target: { value: "lesson 49" } });
  expect(screen.getByText("Child 49")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 51 upcoming trials");
  cancelOnlyRow();
  expect(handleCancel.mock.lastCall).toEqual(["booking-49"]);
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  click("Book a trial");
  expect(setBookOpen.mock.calls).toEqual([[true]]);
});

it("offers four column filters and finds a marked trial outside the first page", async () => {
  setup();
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.getAttribute("value")))
    .toEqual(["student_name", "class_title", "session_date", "marked"]);
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "marked" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Marked" }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(screen.getByText("Child 50")).toBeTruthy();
});

it("draws initials and the class colour without changing a cell's words", () => {
  const { container } = setup([
    { ...upcoming[0], student_name: "Emma Tan", class_title: "Sat 9am", class_colour: "rose" },
    { ...upcoming[1], student_name: "Emma Tan", class_title: "Sat 9am", class_colour: null },
    { ...upcoming[2], student_name: "Ben Lim", class_title: "—" },
  ]);
  const rows = [...container.querySelectorAll("tbody tr")].map(row => [...row.querySelectorAll("td")]);
  expect(rows.map(cells => cells.slice(0, 2).map(cell => cell.textContent))).toEqual([
    ["Emma Tan · student-0", "Sat 9am · class-0"],
    ["Emma Tan · student-1", "Sat 9am · class-1"],
    ["Ben Lim", "—"],
  ]);
  expect(rows.map(cells => cells[0].querySelector("[data-initials]")?.getAttribute("data-initials"))).toEqual(["ET", "ET", "BL"]);
  expect(rows.map(cells => cells[1].querySelector("[aria-hidden]")?.className.match(/bg-\S+/)?.[0]))
    .toEqual(["bg-rose-500", "bg-gray-400", "bg-gray-400"]);
});

it("nothing booked yet: the drawing, today's sentence and the page's one Book button", () => {
  const { container, setBookOpen } = setup([]);
  expect(container.querySelector("svg[viewBox='0 0 180 120']")).toBeTruthy();
  expect(container.querySelector("table")).toBeNull();
  expect(screen.getByText("No trials booked.").parentElement!.textContent).toBe("No trials booked.Book a trial");
  expect(screen.getAllByRole("button", { name: "Book a trial" })).toHaveLength(1);
  click("Book a trial");
  expect(setBookOpen.mock.calls).toEqual([[true]]);
});

it.each(["pickerFailed", "pickerLoading"])("the empty page's Book button is off during %s", key => {
  const { setBookOpen } = setup([], { [key]: true });
  click("Book a trial");
  expect(setBookOpen).not.toHaveBeenCalled();
});

it("a view-only role keeps the header button as it was, searching or not, and gets none in the drawing", () => {
  const { container } = setup([], {}, false);
  const drawing = container.querySelector("svg[viewBox='0 0 180 120']")!.parentElement!;
  expect(screen.getByText("No trials booked.")).toBeTruthy();
  expect(drawing.querySelector("button")).toBeNull();
  const header = screen.getByRole("button", { name: "Book a trial" });
  fireEvent.change(screen.getByLabelText("Search trials"), { target: { value: "zzz" } });
  expect(screen.getByRole("button", { name: "Book a trial" })).toBe(header);
});

it.each([[upcoming], [[]]])("a search with no matches keeps the table and shows no drawing", rows => {
  const { container } = setup(rows);
  fireEvent.change(screen.getByLabelText("Search trials"), { target: { value: "zzz" } });
  expect(container.querySelector("tbody")!.textContent).toBe("No matching trials.");
  expect(container.querySelector("svg[viewBox='0 0 180 120']")).toBeNull();
  expect(screen.getAllByRole("button", { name: "Book a trial" })).toHaveLength(1);
});

it.each([{ loading: true }, { loadFailed: true }])("%j shows no drawing", flags => {
  const { container } = setup([], flags);
  expect(container.querySelector("svg[viewBox='0 0 180 120']")).toBeNull();
  expect(container.querySelector("table")).toBeTruthy();
});
