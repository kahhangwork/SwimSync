import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { HolidaysTable } from "./HolidaysTable";

const first = { id: "a", holiday_date: "2026-12-06", name: "First" };
const second = { id: "b", holiday_date: "2026-12-13", name: "Second" };

function table({ busy = false, readOnly = false } = {}) {
  const actions = { onVoid: vi.fn(), onUnvoid: vi.fn(), onRemove: vi.fn() };
  render(
    <HolidaysTable
      holidays={[first, second]}
      voidCounts={{ [second.holiday_date]: 2 }}
      loading={false}
      busy={busy}
      readOnly={readOnly}
      {...actions}
    />
  );
  return actions;
}

describe("HolidaysTable", () => {
  it("keeps Void lessons and Restore inline and removes the chosen holiday through More actions", () => {
    const { onVoid, onUnvoid, onRemove } = table();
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

  it("disables holiday writes while busy", () => {
    const { onRemove } = table({ busy: true });
    for (const name of ["Void lessons", "Restore"]) {
      expect(screen.getByRole("button", { name })).toHaveProperty("disabled", true);
    }
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
    const remove = screen.getByRole("button", { name: "Remove" });
    expect(remove).toHaveProperty("disabled", true);
    fireEvent.click(remove);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("shows holiday rows without actions in read-only mode", () => {
    table({ readOnly: true });
    for (const holiday of [first, second]) {
      const row = within(screen.getByRole("row", { name: new RegExp(holiday.name) }));
      expect(row.queryByRole("button")).toBeNull();
    }
  });
});
