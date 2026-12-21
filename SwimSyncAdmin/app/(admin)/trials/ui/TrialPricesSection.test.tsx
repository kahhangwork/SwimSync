import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { TrialsState } from "../domain/useTrials";
import { TrialPricesSection } from "./TrialPricesSection";

const rows = Array.from({ length: 51 }, (_, i) => ({
  id: "type-" + i, name: "Group " + i, rate: i === 0 ? null : i === 50 ? 10 : i / 10,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const input = (n: number) => screen.getByLabelText("New trial price for Group " + n);
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search trial prices"), { target: { value } });

function setup(categories = rows, rateBusy: string | null = null) {
  const save = vi.fn();
  function Panel() {
    const [rateDraft, setRateDraft] = useState<Record<string, string>>({});
    const t = { categories, rateDraft, setRateDraft, rateBusy,
      handleSaveRate: (id: string) => save(id, rateDraft[id]) } as unknown as TrialsState;
    return <TrialPricesSection t={t} />;
  }
  render(<Panel />);
  return save;
}

it("sorts saved prices numerically and leaves class-price fallback last in both directions", () => {
  setup();
  expect(screen.queryByText("Group 50")).toBeNull();
  click("Trial price now");
  expect(screen.getAllByRole("row")[1].textContent).toContain("Group 1");
  click("Next");
  expect(screen.getByText("Not set — uses the class price")).toBeTruthy();
  click("Trial price now");
  expect(screen.getAllByRole("row")[1].textContent).toContain("Group 50");
  click("Next");
  expect(screen.getByText("Not set — uses the class price")).toBeTruthy();
  search("class price");
  expect(screen.getByText("Group 0")).toBeTruthy();
  search("S$10.00");
  expect(screen.getByText("Group 50")).toBeTruthy();
});

it("keeps hidden drafts by category across paging, filtering and sort changes", () => {
  const save = setup();
  fireEvent.change(input(0), { target: { value: "17.25" } });
  click("Next");
  expect(screen.getByText(/hidden/i)).toBeTruthy();
  fireEvent.change(input(50), { target: { value: "23" } });
  search("Group 0");
  expect(input(0)).toHaveProperty("value", "17.25");
  click("Save");
  expect(save.mock.calls).toEqual([["type-0", "17.25"]]);
  click("Clear all");
  click("Class type");
  expect(input(50)).toHaveProperty("value", "23");
});

it("offers both filters and distinguishes namesake categories", async () => {
  setup([rows[0], { ...rows[1], name: rows[0].name }]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Class type", "Trial price now"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Group 0.*type-1/ }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(screen.getByText("S$0.10")).toBeTruthy();
});

it("blocks edits and parallel saves during a pending rate write", () => {
  setup(rows.slice(0, 2), rows[0].id);
  expect(input(0)).toHaveProperty("disabled", true);
  expect(input(1)).toHaveProperty("disabled", true);
  for (const button of screen.getAllByRole("button", { name: "Save" })) expect(button).toHaveProperty("disabled", true);
});

it("rejects a nonfinite draft", () => {
  setup([rows[0]]);
  fireEvent.change(input(0), { target: { value: "Infinity" } });
  expect(within(screen.getAllByRole("row")[1]).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
});
