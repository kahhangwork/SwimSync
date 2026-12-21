import { describe, it, expect, type Mock, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HolidaysTable } from "./HolidaysTable";
import { useHolidays } from "../domain/useHolidays";

let read: Mock;
let choices: Mock;
vi.mock("../dao/holidays.repo", () => ({
  myTenantId: async () => "business",
  loadExtensionDays: async () => 2,
  fetchHolidayPage: (...args: unknown[]) => read(...args),
  fetchHolidayChoices: (...args: unknown[]) => choices(...args),
}));

const first = { id: "a", holiday_date: "2026-12-06", name: "First", void_count: 0 };
const second = { id: "b", holiday_date: "2026-12-13", name: "Second", void_count: 2 };

async function table({ busy = false, readOnly = false, rows = [first, second] } = {}) {
  const page = { offset: 0, total: rows.length, scopeTotal: rows.length, revision: "a".repeat(64) };
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, total: 1, rows: [{ value: "2", label: "Two" }] });
  const actions = { onVoid: vi.fn(), onUnvoid: vi.fn(), onRemove: vi.fn() };
  function List() {
    const h = useHolidays();
    return <HolidaysTable
      holidays={h.holidays}
      table={h.table}
      loading={h.loading}
      busy={busy}
      readOnly={readOnly}
      {...actions}
    />;
  }
  render(<List />);
  await screen.findByText("First");
  return actions;
}

describe("HolidaysTable", () => {
  it("keeps Void lessons and Restore inline and removes the chosen holiday through More actions", async () => {
    const { onVoid, onUnvoid, onRemove } = await table();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    for (const [holiday, name, callback] of [
      [first, "Void lessons", onVoid],
      [second, "Restore", onUnvoid],
    ] as const) {
      const row = within(screen.getByRole("row", { name: new RegExp(holiday.name) }));
      expect(row.getAllByRole("button")).toHaveLength(2);
      fireEvent.click(row.getByRole("button", { name }));
      expect(callback.mock.calls).toEqual([[holiday]]);
      fireEvent.click(row.getByRole("button", { name: "More actions" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    }
    expect(onRemove.mock.calls).toEqual([[first], [second]]);
  });

  it("disables holiday writes while busy", async () => {
    const { onRemove } = await table({ busy: true });
    for (const name of ["Void lessons", "Restore"]) {
      expect(screen.getByRole("button", { name })).toHaveProperty("disabled", true);
    }
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
    const remove = screen.getByRole("button", { name: "Remove" });
    expect(remove).toHaveProperty("disabled", true);
    fireEvent.click(remove);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("shows holiday rows without actions in read-only mode", async () => {
    await table({ readOnly: true });
    for (const holiday of [first, second]) {
      const row = within(screen.getByRole("row", { name: new RegExp(holiday.name) }));
      expect(row.queryByRole("button")).toBeNull();
    }
  });
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("pages in server order and resets the offset on literal search", async () => {
  const extra = Array.from({ length: 49 }, (_, i) => ({ ...first, id: String(i), name: "Break " + i }));
  await table({ rows: [first, ...extra, second] });
  expect(screen.queryByText("Second")).toBeNull();
  click("Next");
  await screen.findByText("Second");
  expect(screen.getByText(/Voided.*2 attendance records/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search holidays"), { target: { value: "%_," } });
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "%_,", offset: 0 }));
});

it("applies an attendance count filter and clears it", async () => {
  await table();
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.getAttribute("value")).sort())
    .toEqual(["holiday_date", "name", "void_count"]);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "void_count" } });
  fireEvent.click(await screen.findByText("Two"));
  expect(choices.mock.lastCall?.[1]).toBe("void_count");
  click("Apply");
  await waitFor(() => expect(read.mock.lastCall?.[0].filters).toEqual({ void_count: ["2"] }));
  click("Clear all");
  await waitFor(() => expect(read.mock.lastCall?.[0].filters).toEqual({}));
});

it("hides stale rows during a failed sort and retries the same query", async () => {
  await table();
  let fail!: (e: Error) => void;
  read.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  click("Attendance");
  expect(read.mock.lastCall?.[0].sort.key).toBe("void_count");
  expect(screen.queryByText("First")).toBeNull();
  fail(new Error("offline"));
  await screen.findByRole("alert");
  expect(screen.queryByText("First")).toBeNull();
  click("Retry");
  await screen.findByText("First");
  expect(read.mock.lastCall?.[0].sort.key).toBe("void_count");
});
