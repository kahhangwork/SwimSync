import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import ClassesPage from "../page";

let read: Mock;
const { permState } = vi.hoisted(() => ({
  permState: { status: "ready", perms: { levels: {} as Record<string, string> } },
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => permState }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("../dao/classes.rpc", () => ({}));
vi.mock("../dao/classes.repo", () => {
  const none = async () => ({ data: [], count: 0, error: null });
  return {
    fetchClassPage: (...args: unknown[]) => read(...args),
    fetchClassChoices: async () => ({
      total: 2, scopeTotal: 2, offset: 0, revision: "a".repeat(64),
      rows: [{ value: "north", label: "North" }, { value: "south", label: "South" }],
    }),
    loadCoaches: none, loadCategories: none, loadLocations: none, fetchLevels: none,
    loadEnrolments: none, loadUpcomingBookings: none,
  };
});

const page = (active: number, retired: number) => ({
  total: 0, scopeTotal: active, offset: 0, rows: [], revision: "a".repeat(64), summary: { active, retired },
});
const row = {
  id: "a", title: "Zulu", coach_id: "coach", coach_name: "Lead", day_of_week: "monday",
  start_time: "10:00:00", end_time: "11:00:00", location_id: "north", location_name: "North",
  price_per_lesson: 35, category_id: null, category_default_capacity: 8, capacity: null,
  colour: null, student_count: 2, trial_count: 0, is_active: true, deactivated_at: null,
};
const drawing = () => document.querySelector('svg[viewBox="0 0 180 120"]');
const newClass = () => screen.queryAllByRole("button", { name: "New Class" });
const inToolbar = (button: HTMLElement) =>
  !!button.closest('[data-testid="toolbar"]')?.contains(screen.getByLabelText("Search by class name or coach"));

beforeEach(() => {
  read = vi.fn();
  permState.perms.levels = { operations: "edit", wages: "none", packages: "none" };
});

it("a business with no classes sees the drawing, and the one New Class button moves into it", async () => {
  read.mockResolvedValue(page(0, 0));
  render(<ClassesPage />);
  expect(await screen.findByText("No classes found.")).toBeTruthy();
  expect(drawing()).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  expect(newClass()).toHaveLength(1);
  expect(inToolbar(newClass()[0])).toBe(false);
  fireEvent.click(newClass()[0]);
  expect(screen.getByRole("heading", { name: /class/i, level: 2 })).toBeTruthy();
});

it("a view-only role never sees New Class, with no classes or with some", async () => {
  permState.perms.levels.operations = "view";
  read.mockResolvedValue(page(0, 0));
  const view = render(<ClassesPage />);
  await screen.findByText("No classes found.");
  expect(drawing()).toBeTruthy();
  expect(newClass()).toHaveLength(0);
  view.unmount();
  read.mockResolvedValue({ ...page(1, 0), total: 1, rows: [row] });
  render(<ClassesPage />);
  await screen.findByText("Zulu");
  expect(newClass()).toHaveLength(0);
});

it("retired classes count: the table keeps its row while they are hidden", async () => {
  read.mockResolvedValue(page(0, 2));
  render(<ClassesPage />);
  const cell = await screen.findByText("No classes found.");
  expect(cell.closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
  expect(inToolbar(newClass()[0])).toBe(true);
});

it("a search with no matches keeps the table row", async () => {
  read.mockResolvedValue(page(0, 0));
  render(<ClassesPage />);
  await waitFor(() => expect(drawing()).toBeTruthy());
  fireEvent.change(screen.getByLabelText("Search by class name or coach"), { target: { value: "x" } });
  expect(drawing()).toBeNull();
  const cell = await screen.findByText("No classes found.");
  expect(cell.closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
  expect(newClass()).toHaveLength(1);
});

it("a filter with no matches keeps the table row", async () => {
  read.mockResolvedValue({ ...page(1, 0), total: 1, rows: [row] });
  render(<ClassesPage />);
  await screen.findByText("Zulu");
  read.mockResolvedValue(page(0, 0));
  fireEvent.change(await screen.findByLabelText("Location"), { target: { value: "south" } });
  const cell = await screen.findByText("No classes found.");
  expect(cell.closest("table")).toBeTruthy();
  expect(drawing()).toBeNull();
});

it("loading and a failed read show no drawing", async () => {
  let fail!: (cause: Error) => void;
  read.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  render(<ClassesPage />);
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(drawing()).toBeNull();
  expect(newClass()).toHaveLength(1);
  await act(async () => fail(new Error("offline")));
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  expect(drawing()).toBeNull();
  expect(screen.queryByText("No classes found.")).toBeNull();
  expect(newClass()).toHaveLength(1);
});
