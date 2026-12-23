import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { MakeupsState } from "../domain/useMakeups";
import { UpcomingTable } from "./UpcomingTable";

const bookings = Array.from({ length: 51 }, (_, i) => ({
  id: "booking-" + i, student_id: "student-" + i, student_name: "Child " + i,
  class_id: "class-" + i, class_title: "Lesson " + i,
  session_date: i === 50 ? "2027-01-10" : "2027-01-03", marked: i === 50,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const cancelRow = (row = 0) => {
  fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[row]);
  click("Cancel");
};
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search make-ups"), { target: { value } });

function setup(upcoming: object[] = bookings, flags = {}, canBook = true) {
  const handleCancel = vi.fn();
  const setBookOpen = vi.fn();
  const m = { upcoming, loading: false, loadFailed: false, handleCancel, setBookOpen,
    cancelling: false, pickerLoading: false, pickerFailed: false, ...flags } as unknown as MakeupsState;
  const { container } = render(<UpcomingTable m={m} canBook={canBook} />);
  return { handleCancel, setBookOpen, container };
}

it("pages by lesson date, searches across pages and cancels only the chosen booking", () => {
  const { handleCancel, setBookOpen } = setup();
  expect(screen.queryByText("Child 50")).toBeNull();
  click("Next");
  expect(screen.getByText("Child 50")).toBeTruthy();
  cancelRow();
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
  search("lesson 49");
  expect(screen.getByText("Child 49")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 51 upcoming make-ups");
  cancelRow();
  expect(handleCancel.mock.lastCall).toEqual(["booking-49"]);
  search("2027-01-10");
  expect(screen.getByText("Marked")).toBeTruthy();
  search("%_,");
  expect(screen.getByText("No matching make-ups.")).toBeTruthy();
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  click("Book a make-up");
  expect(setBookOpen.mock.calls).toEqual([[true]]);
});

it("filters separate IDs for namesake children and joining classes", async () => {
  const { handleCancel } = setup([
    bookings[0],
    { ...bookings[1], student_name: "Child 0", class_title: "Lesson 0" },
    { ...bookings[50], student_id: "student-1", student_name: "Child 0", class_title: "Lesson 0" },
  ]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Child", "Joining", "Date", "Status"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Child 0.*student-1/ }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(3);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "class_title" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: /Lesson 0.*class-50/ }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  cancelRow();
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
});

it.each(["pickerFailed", "pickerLoading"])("blocks only new bookings during %s", key => {
  const { setBookOpen, handleCancel } = setup([bookings[0]], { [key]: true });
  click("Book a make-up");
  expect(setBookOpen).not.toHaveBeenCalled();
  cancelRow();
  expect(handleCancel.mock.calls).toEqual([["booking-0"]]);
});

it("blocks duplicate cancellation while a request is pending", () => {
  const { handleCancel } = setup([bookings[0]], { cancelling: true });
  cancelRow();
  expect(handleCancel).not.toHaveBeenCalled();
});

it("keeps the initial empty message distinct from filtered results", () => {
  setup([]);
  expect(screen.getByText("No make-ups booked.")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Total upcoming make-ups: 0");
});

it("draws initials and the class colour without changing a cell's words", () => {
  const { container } = setup([
    { ...bookings[0], student_name: "Emma Tan", class_title: "Sat 9am", class_colour: "rose" },
    { ...bookings[1], student_name: "Emma Tan", class_title: "Sat 9am", class_colour: null },
    { ...bookings[2], student_name: "Ben Lim", class_title: "—" },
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
  expect(screen.getByText("No make-ups booked.").parentElement!.textContent).toBe("No make-ups booked.Book a make-up");
  expect(screen.getAllByRole("button", { name: "Book a make-up" })).toHaveLength(1);
  click("Book a make-up");
  expect(setBookOpen.mock.calls).toEqual([[true]]);
});

it.each(["pickerFailed", "pickerLoading"])("the empty page's Book button is off during %s", key => {
  const { setBookOpen } = setup([], { [key]: true });
  click("Book a make-up");
  expect(setBookOpen).not.toHaveBeenCalled();
});

it("a view-only role keeps the header button as it was, searching or not, and gets none in the drawing", () => {
  const { container } = setup([], {}, false);
  const drawing = container.querySelector("svg[viewBox='0 0 180 120']")!.parentElement!;
  expect(screen.getByText("No make-ups booked.")).toBeTruthy();
  expect(drawing.querySelector("button")).toBeNull();
  const header = screen.getByRole("button", { name: "Book a make-up" });
  fireEvent.change(screen.getByLabelText("Search make-ups"), { target: { value: "zzz" } });
  expect(screen.getByRole("button", { name: "Book a make-up" })).toBe(header);
});

it.each([[bookings], [[]]])("a search with no matches keeps the table and shows no drawing", rows => {
  const { container } = setup(rows);
  fireEvent.change(screen.getByLabelText("Search make-ups"), { target: { value: "zzz" } });
  expect(container.querySelector("tbody")!.textContent).toBe("No matching make-ups.");
  expect(container.querySelector("svg[viewBox='0 0 180 120']")).toBeNull();
  expect(screen.getAllByRole("button", { name: "Book a make-up" })).toHaveLength(1);
});

it.each([{ loading: true }, { loadFailed: true }])("%j shows no drawing", flags => {
  const { container } = setup([], flags);
  expect(container.querySelector("svg[viewBox='0 0 180 120']")).toBeNull();
  expect(container.querySelector("table")).toBeTruthy();
});

it("the menu on the second row cancels the second booking", () => {
  const { handleCancel } = setup(bookings.slice(0, 3));
  cancelRow(1);
  expect(handleCancel.mock.calls).toEqual([["booking-1"]]);
});
