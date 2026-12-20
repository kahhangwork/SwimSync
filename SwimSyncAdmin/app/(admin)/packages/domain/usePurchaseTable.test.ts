import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { usePurchaseTable } from "./usePurchaseTable";

const { page, choices } = vi.hoisted(() => ({ page: vi.fn(), choices: vi.fn() }));
vi.mock("../dao/purchasePage.rpc", () => ({ fetchPurchasePage: page, fetchPurchaseChoices: choices }));

beforeEach(() => {
  vi.clearAllMocks();
  page.mockImplementation(async ({ offset, limit }) => ({
    offset, total: 51, scopeTotal: 51, revision: "a".repeat(64),
    rows: Array.from({ length: Math.min(limit, 51 - offset) }, (_, i) => ({ id: String(i + offset) })),
    summary: { pending: 51, superseded: 3 },
  }));
  choices.mockResolvedValue({ offset: 0, total: 0, scopeTotal: 51, revision: "a".repeat(64), rows: [] });
});

it.each([["held", "parent_name"], ["pending", "requested_at"]] as const)(
  "loads %s in server order, resets filters to page one and refreshes after saving", async (panel, key) => {
    const { result, rerender } = renderHook(version => usePurchaseTable(panel, version), { initialProps: 0 });
    await waitFor(() => expect(result.current.page?.total).toBe(51));
    expect(result.current.query).toMatchObject({ searchField: "all", sort: { key, dir: "asc" }, limit: 50 });
    expect(page.mock.lastCall?.[1]).toBe(panel);
    await act(async () => result.current.setOffset(50));
    expect(result.current.page?.rows[0].id).toBe("50");
    await act(async () => result.current.setFilters({ children: [null] }));
    expect(page.mock.lastCall?.[0]).toMatchObject({ offset: 0, filters: { children: [null] } });
    const count = page.mock.calls.length;
    rerender(1);
    await waitFor(() => expect(page.mock.calls.length).toBeGreaterThan(count));
    expect(page.mock.lastCall?.[0].filters).toEqual({ children: [null] });
  });

it("opts in to superseded requests on both rows and choices, resetting the offset", async () => {
  const { result } = renderHook(() => usePurchaseTable("pending", 0));
  await waitFor(() => expect(result.current.page?.total).toBe(51));
  expect(result.current.showSuperseded).toBe(false);
  await act(async () => result.current.setOffset(50));
  await act(async () => result.current.toggleSuperseded());
  expect(result.current.showSuperseded).toBe(true);
  expect(page.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), "pending", true]);
  await result.current.loadChoices("children");
  expect(choices.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), "children", "pending", true]);
});
