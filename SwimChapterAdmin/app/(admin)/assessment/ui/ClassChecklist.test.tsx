import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { colourFor } from "@/lib/classColours";
import type { ClassRow } from "../types";
import { ClassChecklist } from "./ClassChecklist";

const row = (id: string, patch: Partial<ClassRow> = {}): ClassRow => ({
  id, title: "Class " + id, day_of_week: "monday", start_time: "10:00:00",
  coach: "Lead", coach_id: "lead", location: "Pool", location_id: "pool",
  colour: null, assessed: 1, total: 2, blocked: 0, ...patch,
});
const setup = (rows: ClassRow[], loading = false) =>
  render(<ClassChecklist rows={rows} loading={loading} today="saturday" since="2026-12-01" />);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search classes"), { target: { value } });
const names = () => screen.getAllByRole("link").map(a => a.textContent);

it("puts today first, sorts each group by time and ID, and links through the round across pages", () => {
  const rows = Array.from({ length: 51 }, (_, i) => row(String(i).padStart(2, "0")));
  rows[50] = row("50", { day_of_week: "saturday", start_time: "19:00:00" });
  rows[49] = row("49", { day_of_week: "saturday", start_time: "18:00:00" });
  rows[48] = row("48", { start_time: "07:00:00" });
  setup(rows.reverse());
  expect(names().slice(0, 5)).toEqual(["Class 49", "Class 50", "Class 48", "Class 00", "Class 01"]);
  expect(names()).toHaveLength(50);
  click("Next");
  expect(names()).toEqual(["Class 47"]);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/assessment/47?since=2026-12-01");
  search("today");
  expect(names()).toEqual(["Class 49", "Class 50"]);
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 2 of 51 classes");
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
});

it("sorts weekdays from Monday, numbers naturally and missing coaches last in either direction", () => {
  setup([
    row("10", { day_of_week: "saturday", assessed: 10, total: 12, coach: "B" }),
    row("2", { day_of_week: "friday", assessed: 2, total: 12, coach: "A" }),
    row("3", { coach: null, location: null, total: 0, assessed: 0 }),
  ]);
  click("Day");
  expect(names()).toEqual(["Class 3", "Class 2", "Class 10"]);
  click("Coach");
  expect(names()).toEqual(["Class 2", "Class 10", "Class 3"]);
  click("Coach");
  expect(names()).toEqual(["Class 10", "Class 2", "Class 3"]);
  click("This round");
  expect(names()).toEqual(["Class 2", "Class 10", "Class 3"]);
  click("Class");
  expect(names()).toEqual(["Class 2", "Class 3", "Class 10"]);
  search("no children");
  expect(names()).toEqual(["Class 3"]);
});

it("filters distinct classes, coaches and locations sharing display names and retains the exact link", async () => {
  setup([row("a", { title: "Group" }), row("b", { title: "Group", coach_id: "cover", location_id: "other" })]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Class", "Day", "Coach", "Location", "This round"]);
  await screen.findByRole("checkbox", { name: /Group.*b/ });
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "location" } });
  await screen.findByRole("checkbox", { name: /Pool.*other/ });
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "coach" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: /Lead.*cover/ }));
  click("Apply");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/assessment/b?since=2026-12-01");
});

it("intersects a blank coach filter with blocked level text and distinguishes empty matches", async () => {
  setup([row("a", { blocked: 1, coach: null }), row("b", { blocked: 1 }), row("c", { coach: null })]);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "coach" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: /Blank/ }));
  click("Apply");
  expect(names()).toEqual(["Class a", "Class c"]);
  search("needs a level");
  expect(names()).toEqual(["Class a"]);
  expect(screen.getByText("1 child needs a level")).toBeTruthy();
  search("%_,");
  expect(screen.getByText("No matching classes.")).toBeTruthy();
});

it("does not expose stale links, filter options, totals or pagination during loading", () => {
  setup(Array.from({ length: 51 }, (_, n) => row(String(n))), true);
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
  expect(screen.queryByTestId("list-count")).toBeNull();
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
});

it("orders weekday ties before the class ID at equal times", () => {
  setup([row("a", { day_of_week: "friday" }), row("b")]);
  expect(names()).toEqual(["Class b", "Class a"]);
});

it("does not search hidden duplicate-name IDs", () => {
  setup([row("deadbeef", { title: "Group" }), row("other", { title: "Group" })]);
  expect(names()).toEqual(["Group", "Group"]);
  search("deadbeef");
  expect(screen.queryAllByRole("link")).toEqual([]);
});

const drawing = () => document.querySelector('svg[viewBox="0 0 180 120"]');
const roundCell = () => screen.getAllByRole("row")[1].lastElementChild as HTMLElement;
const width = () => roundCell().querySelector<HTMLElement>("[aria-hidden] > span")?.style.width;

it("shows a bar of assessed children beside today's text, and none for a class with no children", () => {
  const view = setup([row("a", { assessed: 1, total: 4, blocked: 1 })]);
  expect(roundCell().textContent).toBe("1 of 4 assessed1 child needs a level");
  expect(width()).toBe("25%");
  view.unmount();
  setup([row("b", { assessed: 0, total: 0 })]);
  expect(roundCell().textContent).toBe("No children");
  expect(width()).toBeUndefined();
});

it("marks the linked class with its colour", () => {
  setup([row("a", { colour: "rose" })]);
  const cell = screen.getByRole("link", { name: "Class a" }).closest("td")!;
  expect(cell.textContent).toBe("Class a");
  expect(cell.querySelector("[aria-hidden]")!.className).toContain(colourFor("rose").dot);
});

it("with no active classes shows the drawing and the way to Classes", () => {
  setup([]);
  expect(screen.getByText("No active classes.")).toBeTruthy();
  expect(drawing()).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getByRole("link", { name: "Go to Classes" }).getAttribute("href")).toBe("/classes");
});

it("a narrowed or loading list keeps its table and shows no drawing", () => {
  const view = setup([row("a")]);
  search("zzz");
  expect(screen.getByText("No matching classes.").closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
  view.unmount();
  const empty = setup([]);
  search("zzz");
  expect(screen.getByText("No matching classes.").closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
  empty.unmount();
  setup([], true);
  expect(screen.getByText("Loading…").closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
});
