import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";
import { RoleGrid } from "./RoleGrid";

const saved: Grid = { ...NO_ACCESS, operations: "view", pricing: "edit" };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search areas"), { target: { value } });
const radio = (name: string) => screen.getByRole("radio", { name });
const areas = () => screen.getAllByRole("row").slice(1).map(row =>
  within(row).getAllByRole("radio")[0].getAttribute("aria-label")?.split(":")[0]);

it("searches labels, hints and selected levels, keeping all read-only controls disabled", () => {
  render(<RoleGrid grid={saved} />);
  expect(screen.getAllByRole("radio")).toHaveLength(24);
  search("HOLIDAYS");
  expect(areas()).toEqual(["Operations"]);
  search("profile");
  expect(areas()).toEqual(["Business profile"]);
  search("View");
  expect(areas()).toEqual(["Operations"]);
  search("Edit");
  expect(areas()).toEqual(["Pricing"]);
  search("%_,");
  expect(screen.getByText("No matching areas.")).toBeTruthy();
  click("Clear all");
  for (const item of screen.getAllByRole("radio")) expect(item).toHaveProperty("disabled", true);
});

it("sorts by displayed area and each selected permission", () => {
  render(<RoleGrid grid={saved} />);
  expect(areas()[0]).toBe("Accounting");
  click("Area");
  expect(areas()[0]).toBe("Wages");
  for (const [label, selected] of [["View", "Operations"], ["Edit", "Pricing"], ["None", "Accounting"]]) {
    click(label);
    expect(areas()[0]).toBe(selected);
    click(label);
    expect(areas()[0]).not.toBe(selected);
  }
});

it("intersects area and level filters against the original permissions while editing the entire role", async () => {
  const change = vi.fn();
  function Editor() {
    const [grid, setGrid] = useState(saved);
    return <RoleGrid grid={grid} saved={saved} onChange={next => { change(next); setGrid(next); }} />;
  }
  render(<Editor />);
  expect(screen.getByText(/original permissions/i)).toBeTruthy();
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Area", "None", "View", "Edit"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Operations" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Accounting" }));
  click("Apply");
  expect(areas()).toEqual(["Accounting", "Operations"]);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "view" } });
  await screen.findByRole("checkbox", { name: "Not selected" });
  fireEvent.click(screen.getByRole("checkbox", { name: "Selected" }));
  click("Apply");
  expect(areas()).toEqual(["Operations"]);
  fireEvent.click(radio("Operations: None"));
  expect(radio("Operations: None")).toHaveProperty("checked", true);
  expect(screen.getByText(/needs Operations at least View/)).toBeTruthy();
  click("Clear all");
  search("Pricing");
  fireEvent.click(radio("Pricing: None"));
  expect(change.mock.lastCall).toEqual([{ ...saved, operations: "none", pricing: "none" }]);
  expect(screen.queryByText(/needs Operations at least View/)).toBeNull();
  search("View");
  expect(areas()).toEqual(["Operations"]);
  expect(radio("Operations: None")).toHaveProperty("checked", true);
});
