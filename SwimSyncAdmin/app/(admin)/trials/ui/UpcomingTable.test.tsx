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

function setup() {
  const handleCancel = vi.fn();
  const setBookOpen = vi.fn();
  const t = { upcoming, loading: false, loadFailed: false, handleCancel, setBookOpen,
    cancelling: false, cancelError: null, coverageError: false,
    covMap: new Map([["student-50", { coverage: "ad_hoc" }]]) } as unknown as TrialsState;
  render(<UpcomingTable t={t} />);
  return { handleCancel, setBookOpen };
}

it("pages by lesson date and targets the correct booking when searching across pages", () => {
  const { handleCancel, setBookOpen } = setup();
  expect(screen.queryByText("Child 50")).toBeNull();
  click("Next");
  expect(screen.getByText("Child 50")).toBeTruthy();
  expect(screen.getByText("Ad-hoc")).toBeTruthy();
  click("Cancel");
  expect(handleCancel.mock.calls).toEqual([["booking-50"]]);
  fireEvent.change(screen.getByLabelText("Search trials"), { target: { value: "lesson 49" } });
  expect(screen.getByText("Child 49")).toBeTruthy();
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 51 upcoming trials");
  click("Cancel");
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
