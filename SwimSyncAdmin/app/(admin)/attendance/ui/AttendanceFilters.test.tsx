import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AttendanceQuery } from "../types";
import { AttendanceFilters } from "./AttendanceFilters";

const query: AttendanceQuery = {
  search: "", searchField: "student", filters: {}, offset: 0, limit: 50,
  sort: { key: "session_date", dir: "desc" },
};
const dates = { from: ["2026-10-01"], to: ["2026-12-31"] };
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const enter = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

function setup(filters: AttendanceQuery["filters"] = {}) {
  const props = {
    query: { ...query, filters }, change: vi.fn(), onExport: vi.fn(), onClear: vi.fn(),
    exportDisabled: false,
    loadChoices: vi.fn().mockResolvedValue([{ value: "coach2", label: "Sam (South)" }]),
  };
  render(<AttendanceFilters {...props} />);
  return props;
}

it("keeps student search and passes class and coach search to the query", () => {
  const { change, onExport } = setup();
  const field = screen.getByRole("combobox", { name: "Search by" });
  enter(screen.getByPlaceholderText("Search by student..."), "Lee");
  enter(field, "class");
  enter(field, "coach");
  expect(change.mock.calls).toEqual([[{ search: "Lee" }], [{ searchField: "class" }], [{ searchField: "coach" }]]);
  press("Export CSV");
  expect(onExport).toHaveBeenCalledOnce();
});

it("keeps both dates and class ID while applying coach choices and removing columns", async () => {
  const filters = { ...dates, class_title: ["class1"] };
  const { change, loadChoices } = setup(filters);
  press("Filters");
  const column = screen.getByRole("combobox", { name: /Filter column/ });
  expect(within(column).getAllByRole("option").map(item => item.getAttribute("value")))
    .toEqual(["student_name", "class_title", "coach_name", "session_date", "status"]);
  enter(column, "coach_name");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Sam (South)" }));
  expect(loadChoices).toHaveBeenLastCalledWith("coach_name");
  press("Apply");
  expect(change).toHaveBeenCalledWith({ filters: { ...filters, coach_name: ["coach2"] } });
  press("Remove Class filter");
  expect(change).toHaveBeenLastCalledWith({ filters: dates });
});

it("shows multiple statuses and only replaces the selected shortcut or date", () => {
  const filters = { ...dates, status: ["present", "absent"] };
  const { change } = setup(filters);
  const status = screen.getByRole("combobox", { name: "Status" });
  expect(within(status).getByRole("option", { selected: true }).textContent).toBe("2 statuses");
  enter(status, "holiday");
  expect(change).toHaveBeenLastCalledWith({ filters: { ...dates, status: ["holiday"] } });
  enter(status, "All");
  expect(change).toHaveBeenLastCalledWith({ filters: dates });
  enter(screen.getByLabelText("From"), "");
  expect(change).toHaveBeenLastCalledWith({ filters: { status: filters.status, to: dates.to } });
  enter(screen.getByLabelText("To"), "2026-11-01");
  expect(change).toHaveBeenLastCalledWith({ filters: { ...filters, to: ["2026-11-01"] } });
});

it("offers Clear all for dates alone", () => {
  const { onClear } = setup(dates);
  press("Clear all");
  expect(onClear).toHaveBeenCalledOnce();
});
