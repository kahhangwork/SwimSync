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
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search make-ups"), { target: { value } });

function setup(upcoming = bookings, flags = {}) {
  const handleCancel = vi.fn();
  const setBookOpen = vi.fn();
  const m = { upcoming, loading: false, loadFailed: false, handleCancel, setBookOpen,
    cancelling: false, pickerLoading: false, pickerFailed: false, ...flags } as unknown as MakeupsState;
  render(<UpcomingTable m={m} />);
  return { handleCancel, setBookOpen };
}

it("pages by lesson date, searches across pages and cancels only the chosen booking", () => {
  const { handleCancel, setBookOpen } = setup();
  expect(screen.queryByText("Child 50")).toBeNull();
  click("Next");
  expect(screen.getByText("Child 50")).toBeTruthy();
  click("Cancel");
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
  search("lesson 49");
  expect(screen.getByText("Child 49")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 51 upcoming make-ups");
  click("Cancel");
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
  click("Cancel");
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
});

it.each(["pickerFailed", "pickerLoading"])("blocks only new bookings during %s", key => {
  const { setBookOpen, handleCancel } = setup([bookings[0]], { [key]: true });
  click("Book a make-up");
  expect(setBookOpen).not.toHaveBeenCalled();
  click("Cancel");
  expect(handleCancel.mock.calls).toEqual([["booking-0"]]);
});

it("blocks duplicate cancellation while a request is pending", () => {
  const { handleCancel } = setup([bookings[0]], { cancelling: true });
  click("Cancel");
  expect(handleCancel).not.toHaveBeenCalled();
});

it("keeps the initial empty message distinct from filtered results", () => {
  setup([]);
  expect(screen.getByText("No make-ups booked.")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Total upcoming make-ups: 0");
});
