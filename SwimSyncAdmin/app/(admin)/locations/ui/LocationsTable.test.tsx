import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { useLocations } from "../domain/useLocations";
import { LocationsTable } from "./LocationsTable";

let read: Mock;
let choices: Mock;
let openEdit: Mock;
vi.mock("../dao/locations.repo", () => ({
  fetchLocationPage: (...args: unknown[]) => read(...args),
  fetchLocationChoices: (...args: unknown[]) => choices(...args),
}));

const rows = Array.from({ length: 51 }, (_, i) => ({
  id: String(i), name: "Pool " + i, sort_order: 51 - i, address: null, notes: null,
  active_class_count: 0, retired_class_count: 1,
}));
const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64), offset: 0, summary: { nextOrder: 52 } };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function Table() {
  return <LocationsTable model={useLocations()} openEdit={openEdit} />;
}

beforeEach(() => {
  openEdit = vi.fn();
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, rows: [], total: 0 });
});

it("pages in server order, edits the current row and resets the offset on literal search", async () => {
  render(<Table />);
  await screen.findByText("1–50 of 51");
  expect(within(screen.getAllByRole("row")[1]).getByText("Pool 0")).toBeTruthy();
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByTitle(/0 active. 1 retired class/)).toBeTruthy();
  click("Edit");
  expect(openEdit).toHaveBeenCalledWith(rows[50]);
  fireEvent.change(screen.getByLabelText("Search locations"), { target: { value: "%_," } });
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "%_,", offset: 0 }));
});

it("offers all five filters and loads class count choices", async () => {
  render(<Table />);
  await screen.findByText("Pool 0");
  click("Filters");
  expect(screen.getAllByRole("option").map(option => option.getAttribute("value")).sort())
    .toEqual(["active_class_count", "address", "name", "notes", "sort_order"]);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "active_class_count" } });
  await waitFor(() => expect(choices.mock.lastCall?.[1]).toBe("active_class_count"));
});

it("hides stale rows during sorting and on failure, then retries the same sort", async () => {
  render(<Table />);
  await screen.findByText("Pool 0");
  let fail!: (reason: Error) => void;
  read.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  click("Notes");
  expect(read.mock.lastCall?.[0].sort.key).toBe("notes");
  expect(screen.queryByText("Pool 0")).toBeNull();
  fail(new Error("offline"));
  await screen.findByRole("alert");
  expect(screen.queryByText("Pool 0")).toBeNull();
  expect(screen.queryByText(/No locations yet/)).toBeNull();
  click("Retry");
  await screen.findByText("Pool 0");
  expect(read.mock.lastCall?.[0].sort.key).toBe("notes");
});
