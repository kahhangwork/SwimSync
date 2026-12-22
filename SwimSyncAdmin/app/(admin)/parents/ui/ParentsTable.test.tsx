import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import ParentsPage from "../page";

let read: Mock;
let choices: Mock;
let save: Mock;
let sizes: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/packageSizes.repo", () => ({ readPackageSizes: (...args: unknown[]) => sizes(...args) }));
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
  sizes = vi.fn().mockResolvedValue([]);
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

it("puts initials beside the parent", async () => {
  render(<ParentsPage />);
  const cell = (await screen.findByText("Zulu")).closest("td")!;
  expect(cell.textContent).toBe("Zulu");
  expect(cell.querySelector("[data-initials]")?.getAttribute("data-initials")).toBe("Z");
});

describe("the lessons-left bar", () => {
  const paid = (left: number) => ({ ...page, total: 1, scopeTotal: 1, summary: { canSeePayment: true },
    rows: [{ ...rows[1], lessons_remaining: left }] });
  const size = { id: "k", parentId: "1", tenantId: "school", studentId: null, categoryId: null,
    startsOn: "2020-01-01", expiresOn: null, bought: 10, left: 8 };
  const cell = (left: number) => screen.getByText(`Package · ${left} left`).closest("td")!;
  const bar = (left: number) => cell(left).querySelector<HTMLElement>("[style]")?.style.width;

  it("fills to the family's share, keeps the chip, and refreshes with the list", async () => {
    read.mockResolvedValue(paid(8));
    sizes.mockResolvedValue([size]);
    render(<ParentsPage />);
    await waitFor(() => expect(bar(8)).toBe("80%"));
    expect(cell(8).textContent).toBe("Package · 8 left");
    expect(sizes).toHaveBeenCalledTimes(1);
    read.mockResolvedValue(paid(5));
    sizes.mockResolvedValue([{ ...size, left: 5 }]);
    fireEvent.click(screen.getByRole("button", { name: "Parent" }));
    await waitFor(() => expect(bar(5)).toBe("50%"));
    expect(sizes).toHaveBeenCalledTimes(2);
  });

  it.each([["do not add up", async () => [{ ...size, left: 7 }]], ["fail to load", async () => { throw new Error("offline"); }]])(
    "is not drawn, with no error, when the packages %s", async (_, answer) => {
      read.mockResolvedValue(paid(8));
      sizes.mockImplementation(answer);
      render(<ParentsPage />);
      await waitFor(() => expect(sizes).toHaveBeenCalled());
      await act(async () => {});
      expect(bar(8)).toBeUndefined();
      expect(screen.queryByText(/offline/)).toBeNull();
    });

  it("reads no packages for a role that cannot see payment", async () => {
    read.mockResolvedValue({ ...page, rows: page.rows.map(row => ({ ...row, lessons_remaining: 8 })) });
    render(<ParentsPage />);
    await screen.findByText("1–50 of 51");
    await act(async () => {});
    expect(sizes).not.toHaveBeenCalled();
  });
});

describe("a business with no families", () => {
  beforeEach(() => { read.mockResolvedValue({ ...page, rows: [], total: 0, scopeTotal: 0 }); });

  it("shows the drawing with a link to Students", async () => {
    render(<ParentsPage />);
    await screen.findByText("No families found.");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("link", { name: "Go to Students" }).getAttribute("href")).toBe("/students");
  });

  it("keeps the table when a search or Include inactive narrows the list", async () => {
    render(<ParentsPage />);
    await screen.findByText("No families found.");
    fireEvent.click(screen.getByRole("checkbox", { name: "Include inactive" }));
    await screen.findByText("No families found.", { selector: "td" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Include inactive" }));
    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    fireEvent.change(screen.getByPlaceholderText("Search by parent name or email..."), { target: { value: "zed" } });
    await screen.findByText("No families found.", { selector: "td" });
  });
});
