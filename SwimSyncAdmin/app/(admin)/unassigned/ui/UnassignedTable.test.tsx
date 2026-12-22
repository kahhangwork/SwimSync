import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import UnassignedPage from "../page";

let read: Mock;
let choices: Mock;
vi.mock("../dao/unassigned.repo", () => ({
  fetchQueuePage: (...args: unknown[]) => read(...args),
  fetchQueueChoices: (...args: unknown[]) => choices(...args),
  loadCoaches: async () => ({ data: [] }),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const rows = Array.from({ length: 51 }, (_, index) => ({
  id: String(index), full_name: index === 0 ? "Zulu" : "Child " + index,
  parent_name: "Guardian", coverage: null,
}));
const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64), offset: 0,
  rows: rows.slice(0, 50), summary: { canSeePayment: false } };
const paidPage = { ...page, summary: { canSeePayment: true },
    rows: page.rows.map(row => ({ ...row, coverage: { coverage: "package", lessonsRemaining: 8 } })) };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, rows: [], total: 0 });
});

it("keeps server order and resets the offset on student or parent search", async () => {
  render(<UnassignedPage />);
  await screen.findByText("1–50 of 51");
  expect(within(screen.getAllByRole("row")[1]).getByText("Zulu")).toBeTruthy();
  expect(read.mock.lastCall?.[0]).toMatchObject({
    sort: { key: "full_name", dir: "asc" }, searchField: "all", limit: 50,
  });
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByText("Child 50")).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("Search by student or parent name..."), { target: { value: "guardian" } });
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "guardian", offset: 0 }));
  click("Clear all");
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "", filters: {} }));
});

it("removes payment cells and choices when access is lost between pages", async () => {
  read.mockResolvedValueOnce(paidPage);
  choices.mockResolvedValueOnce({ ...paidPage, total: 1, rows: [{ value: "0", label: "Zulu choice" }] });
  render(<UnassignedPage />);
  await screen.findByText("Payment");
  expect(screen.getAllByText(/8 left/)).toHaveLength(50);
  click("Filters");
  await screen.findByText("Zulu choice");
  expect(screen.getAllByRole("option")).toHaveLength(3);
  click("Close");
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.queryByText("Payment")).toBeNull();
  expect(screen.queryByText(/8 left/)).toBeNull();
  click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(screen.queryByRole("option", { name: "Payment" })).toBeNull();
});

it("offers retry after failure without showing an empty queue", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  render(<UnassignedPage />);
  await screen.findByRole("alert");
  expect(screen.queryByText("No unassigned children found.")).toBeNull();
  click("Retry");
  await screen.findByText("1–50 of 51");
});

it("keeps focus on Payment without displaying stale balances during a sort", async () => {
  read.mockResolvedValueOnce(paidPage)
    .mockImplementationOnce(() => new Promise(() => {}));
  render(<UnassignedPage />);
  const button = await screen.findByRole("button", { name: "Payment" });
  expect(screen.getAllByText(/8 left/)).toHaveLength(50);
  button.focus();
  fireEvent.click(button);
  expect(read.mock.lastCall?.[0].sort.key).toBe("payment");
  expect(screen.queryByText(/8 left/)).toBeNull();
  expect(document.activeElement === button).toBe(true);
});

it.each(["student summary", "payment denial"])("removes payment access on a fresh %s without navigating", async mode => {
  read.mockResolvedValueOnce(paidPage);
  if (mode === "payment denial") {
    choices.mockResolvedValueOnce({ ...page, total: 1, summary: { canSeePayment: true },
      rows: [{ value: "0", label: "Zulu choice" }] })
      .mockRejectedValueOnce(Object.assign(new Error("Denied"), { code: "42501" }));
  }
  render(<UnassignedPage />);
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
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(screen.queryByRole("option", { name: "Payment" })).toBeNull();
});

it("retries a denied Payment sort with student order and no payment filter", async () => {
  choices.mockResolvedValueOnce({ ...paidPage, total: 1, rows: [{ value: "0", label: "Zulu choice" }] })
    .mockResolvedValueOnce({ ...paidPage, total: 1, rows: [{ value: "package", label: "Package" }] });
  read.mockResolvedValueOnce(paidPage).mockResolvedValueOnce(paidPage)
    .mockRejectedValueOnce(Object.assign(new Error("Denied"), { code: "42501" }));
  render(<UnassignedPage />);
  await screen.findByText("Payment");
  click("Filters");
  await screen.findByText("Zulu choice");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "payment" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Package" }));
  click("Apply");
  await screen.findByText("1–50 of 51");
  expect(read.mock.lastCall?.[0].filters.payment).toEqual(["package"]);
  click("Payment");
  await screen.findByRole("alert");
  expect(read.mock.lastCall?.[0].filters.payment).toEqual(["package"]);
  expect(read.mock.lastCall?.[0].sort.key).toBe("payment");
  expect(screen.queryByText(/8 left/)).toBeNull();
  click("Retry");
  await screen.findByText("1–50 of 51");
  expect(read.mock.lastCall?.[0].sort).toEqual({ key: "full_name", dir: "asc" });
  expect(read.mock.lastCall?.[0].filters).not.toHaveProperty("payment");
});

const drawing = (container: HTMLElement) => container.querySelector("svg[viewBox='0 0 180 120']");
const nobody = { ...page, rows: [], total: 0, scopeTotal: 0 };

it("draws the child's initials without changing the name", async () => {
  render(<UnassignedPage />);
  const cell = (await screen.findByText("Child 1")).closest("td")!;
  expect(cell.textContent).toBe("Child 1");
  expect(cell.querySelector("[data-initials]")?.getAttribute("data-initials")).toBe("C1");
});

it("nobody waiting: the drawing, today's sentence and a way to Students", async () => {
  read.mockResolvedValue(nobody);
  const { container } = render(<UnassignedPage />);
  expect(drawing(container)).toBeNull();
  await screen.findByText("No unassigned children found.");
  expect(drawing(container)).toBeTruthy();
  expect(container.querySelector("table")).toBeNull();
  expect(screen.getByRole("link", { name: "Go to Students" }).getAttribute("href")).toBe("/students");
});

it("a search with no matches keeps the table and shows no drawing", async () => {
  read.mockImplementation(async ({ search }) => (search ? { ...nobody, scopeTotal: 51 } : page));
  const { container } = render(<UnassignedPage />);
  await screen.findByText("1–50 of 51");
  fireEvent.change(screen.getByPlaceholderText("Search by student or parent name..."), { target: { value: "zzz" } });
  const row = await screen.findByText("No unassigned children found.");
  expect(row.closest("table")).toBeTruthy();
  expect(drawing(container)).toBeNull();
});

it("a failed load shows no drawing", async () => {
  read.mockRejectedValue(new Error("offline"));
  const { container } = render(<UnassignedPage />);
  await screen.findByRole("alert");
  expect(drawing(container)).toBeNull();
});
