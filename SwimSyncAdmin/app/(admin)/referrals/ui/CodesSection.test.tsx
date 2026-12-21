import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CodesSection } from "./CodesSection";

const rows = Array.from({ length: 51 }, (_, i) => ({
  membership_id: "m-" + i, parent_id: "p-" + i, name: "Family " + i,
  code: i === 50 ? null : "TOKEN-" + i, disabled_at: i === 50 ? "2026-12-02T12:00:00Z" : null,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("sorts families before paging, searches across pages and toggles the exact membership", () => {
  const onToggle = vi.fn();
  render(<CodesSection memberships={rows.slice().reverse()} busy={false} onToggle={onToggle} />);
  expect(screen.queryByText("Family 50")).toBeNull();
  click("Next");
  click("Enable");
  expect(onToggle.mock.calls[0][0]).toBe(rows[50]);
  fireEvent.change(screen.getByLabelText("Search codes"), { target: { value: "token-49" } });
  click("Disable");
  expect(onToggle.mock.calls[1][0]).toBe(rows[49]);
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  expect(screen.getByText(/leaked code/)).toBeTruthy();
});

it("finds a blank code through filters and preserves busy guards", async () => {
  render(<CodesSection memberships={rows} busy={true} onToggle={vi.fn()} />);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Family", "Code", "Status"]);
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "code" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: /Blank/ }));
  click("Apply");
  expect(screen.getByText("Family 50")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Enable" })).toHaveProperty("disabled", true);
});
