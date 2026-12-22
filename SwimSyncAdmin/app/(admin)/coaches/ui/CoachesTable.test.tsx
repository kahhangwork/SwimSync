import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { useCoaches } from "../domain/useCoaches";
import { useCoachRates } from "../domain/useCoachRates";
import { CoachesTable } from "./CoachesTable";

let read: Mock;
let choices: Mock;
vi.mock("../dao/coaches.api", () => ({}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ status: "ready", perms: { levels: { operations: "edit", wages: "none" } } }),
}));
vi.mock("../dao/coaches.repo", () => ({
  fetchCoachPage: (...args: unknown[]) => read(...args),
  fetchCoachChoices: (...args: unknown[]) => choices(...args),
}));

const rows = Array.from({ length: 51 }, (_, i) => ({
  id: String(i), profile_id: "p" + i, full_name: i === 0 ? "Zulu" : "Coach " + i,
  phone: null, email: "—", class_titles: ["Lane"], disabled_at: i === 50 ? "2026-01-01" : null,
}));
const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64), offset: 0 };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function Table() {
  const model = useCoaches();
  return <CoachesTable model={model} pay={useCoachRates(model.list.page)} />;
}
beforeEach(() => {
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, rows: [], total: 0 });
});

it("preserves server order, pages through disabled coaches and resets the offset on search", async () => {
  render(<Table />);
  await screen.findByText("1–50 of 51");
  expect(within(screen.getAllByRole("row")[1]).getByText("Zulu")).toBeTruthy();
  expect(read.mock.lastCall?.[0]).toMatchObject({ sort: { key: "full_name", dir: "asc" },
    limit: 50, searchField: "all", filters: {} });
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByRole("button", { name: "Reactivate" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search coaches"), { target: { value: "%_," } });
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "%_,", offset: 0 }));
});

it("loads class choices through the five-column filter panel", async () => {
  render(<Table />);
  await screen.findByText("Zulu");
  click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(5);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "classes" } });
  await waitFor(() => expect(choices.mock.lastCall?.[1]).toBe("classes"));
});

it("offers retry after failure without showing an empty coach list", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  render(<Table />);
  await screen.findByRole("alert");
  expect(screen.queryByText("No coaches yet.")).toBeNull();
  click("Retry");
  await screen.findByText("1–50 of 51");
});

it("asks the server to sort classes and hides stale rows while waiting", async () => {
  render(<Table />);
  await screen.findByText("Zulu");
  read.mockImplementationOnce(() => new Promise(() => {}));
  click("Classes");
  expect(read.mock.lastCall?.[0].sort.key).toBe("classes");
  expect(screen.queryByText("Zulu")).toBeNull();
});
