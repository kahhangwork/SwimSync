import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import ParentsPage from "../page";

let read: Mock;
let choices: Mock;
let save: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("../dao/parents.repo", () => ({
  fetchFamilyPage: (...args: unknown[]) => read(...args),
  fetchFamilyChoices: (...args: unknown[]) => choices(...args),
}));
vi.mock("../dao/parents.rpc", () => ({ setFamilyActiveDao: (...args: unknown[]) => save(...args) }));

const family = (index: number) => ({
  id: String(index), parent_id: String(index), tenant_id: "school",
  full_name: index === 0 ? "Zulu" : "Family " + index, email: "—", phone: null,
  is_active: index !== 50, inactivated_at: null, lessons_remaining: null, children: [],
});
const rows = Array.from({ length: 51 }, (_, i) => family(i));
const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64), offset: 0,
  rows: rows.slice(0, 50), summary: { canSeePayment: false } };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, rows: [], total: 0 });
  save = vi.fn();
});

it("keeps response order, includes inactive families by default and resets the offset on scope and search changes", async () => {
  render(<ParentsPage />);
  await screen.findByText("1–50 of 51");
  expect(within(screen.getAllByRole("row")[1]).getByText("Zulu")).toBeTruthy();
  expect(read.mock.lastCall).toEqual([expect.objectContaining({
    sort: { key: "full_name", dir: "asc" }, searchField: "all", limit: 50,
  }), true]);
  expect(screen.queryByText("Payment")).toBeNull();
  expect(screen.queryByText("Ad-hoc")).toBeNull();
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByRole("button", { name: "Reactivate" })).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Include inactive" }));
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), false]));
  fireEvent.change(screen.getByPlaceholderText("Search by parent name or email..."), { target: { value: "family-" } });
  await waitFor(() => expect(read.mock.lastCall?.[0].search).toBe("family-"));
  click("Clear all");
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({ search: "", filters: {} }), true]));
});

it("removes payment cells and choices when access is lost between pages", async () => {
  read.mockResolvedValueOnce({ ...page, summary: { canSeePayment: true },
    rows: page.rows.map(row => ({ ...row, lessons_remaining: 8 })) });
  render(<ParentsPage />);
  await screen.findByText("Payment");
  expect(screen.getAllByText(/8 left/)).toHaveLength(50);
  click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(6);
  click("Close");
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.queryByText("Payment")).toBeNull();
  expect(screen.queryByText(/8 left/)).toBeNull();
  click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(5);
  expect(screen.queryByRole("option", { name: "Payment" })).toBeNull();
});

it("offers retry after failure without showing an empty family list", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  render(<ParentsPage />);
  await screen.findByRole("alert");
  expect(screen.queryByText("No families found.")).toBeNull();
  click("Retry");
  await screen.findByText("1–50 of 51");
});

it("keeps focus on Payment without displaying stale balances during a sort", async () => {
  read.mockResolvedValueOnce({ ...page, summary: { canSeePayment: true },
    rows: page.rows.map(row => ({ ...row, lessons_remaining: 8 })) })
    .mockImplementationOnce(() => new Promise(() => {}));
  render(<ParentsPage />);
  const button = await screen.findByRole("button", { name: "Payment" });
  expect(screen.getAllByText(/8 left/)).toHaveLength(50);
  button.focus();
  fireEvent.click(button);
  expect(read.mock.lastCall?.[0].sort.key).toBe("payment");
  expect(screen.queryByText(/8 left/)).toBeNull();
  expect(document.activeElement === button).toBe(true);
});

it.each(["Cancel", "Dismiss"])("prevents %s while saving and shows any reactivation refusal", async name => {
  let finish!: (value: { error: string }) => void;
  save.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  read.mockResolvedValueOnce({ ...page, rows: [rows[50]], total: 1, scopeTotal: 1 });
  render(<ParentsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Reactivate" }));
  const heading = screen.getByRole("heading", { name: "Reactivate Family 50?" });
  const modal = within(heading.closest("div.fixed") as HTMLElement);
  fireEvent.click(modal.getByRole("button", { name: "Reactivate" }));
  expect(save).toHaveBeenCalledWith("50", "school", true, []);
  fireEvent.click(modal.getByRole("button", { name }));
  expect(document.body.contains(heading)).toBe(true);
  finish({ error: "Reactivation denied" });
  await screen.findByText("Reactivation denied");
  click(name);
  expect(document.body.contains(heading)).toBe(false);
});

it.each(["parent summary", "payment denial"])("removes payment access on a fresh %s without navigating", async mode => {
  read.mockResolvedValueOnce({ ...page, summary: { canSeePayment: true },
    rows: page.rows.map(row => ({ ...row, lessons_remaining: 8 })) });
  if (mode === "payment denial") {
    choices.mockResolvedValueOnce({ ...page, total: 1, summary: { canSeePayment: true },
      rows: [{ value: "0", label: "Zulu choice" }] })
      .mockRejectedValueOnce(Object.assign(new Error("Denied"), { code: "42501" }));
  }
  render(<ParentsPage />);
  await screen.findByText("Payment");
  expect(screen.getAllByText(/8 left/)).toHaveLength(50);
  click("Filters");
  expect(choices.mock.calls[0][1]).toBe("full_name");
  if (mode === "payment denial") {
    await screen.findByText("Zulu choice");
    expect(screen.getByRole("option", { name: "Payment" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "payment" } });
    expect(choices.mock.calls[1][1]).toBe("payment");
  }
  await waitFor(() => expect(screen.queryAllByText(/8 left/)).toHaveLength(0));
  expect(screen.queryByRole("button", { name: "Payment" })).toBeNull();
  if (!screen.queryByRole("combobox")) click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(5);
  expect(screen.queryByRole("option", { name: "Payment" })).toBeNull();
});
