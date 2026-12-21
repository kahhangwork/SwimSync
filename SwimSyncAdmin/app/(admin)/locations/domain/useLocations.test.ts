import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useLocations } from "./useLocations";

function createRepo() {
  return {
    fetchLocationPage: vi.fn().mockResolvedValue(page),
    fetchLocationChoices: vi.fn(),
    archiveLocation: vi.fn().mockResolvedValue({ error: null }),
  };
}

let repo: ReturnType<typeof createRepo>;
vi.mock("../dao/locations.repo", () => ({
  fetchLocationPage: (...args: unknown[]) => repo.fetchLocationPage(...args),
  fetchLocationChoices: (...args: unknown[]) => repo.fetchLocationChoices(...args),
  archiveLocation: (...args: unknown[]) => repo.archiveLocation(...args),
}));

const rows = ["Bay", "Reef"].map((name, i) => ({
  id: String(i), name, address: null, notes: null, sort_order: 2 - i,
  active_class_count: i * 2, retired_class_count: 1,
}));
const page = { rows, offset: 0, total: 2, scopeTotal: 80, revision: "a".repeat(64), summary: { nextOrder: 94 } };

beforeEach(() => {
  repo = createRepo();
});

async function mounted() {
  const h = renderHook(() => useLocations());
  await waitFor(() => expect(h.result.current.table.pending).toBe(false));
  return h;
}

it("requests ascending order and preserves response order", async () => {
  const { result } = await mounted();
  expect(repo.fetchLocationPage.mock.lastCall?.[0]).toMatchObject({
    searchField: "all", sort: { key: "sort_order", dir: "asc" }, filters: {}, offset: 0, limit: 50,
  });
  expect(result.current.visible).toEqual(rows);
});

it("warns about active classes before attempting removal", async () => {
  const { result } = await mounted();
  act(() => result.current.setRemoving(rows[1]));
  await act(async () => { await result.current.remove(rows[1]); });
  expect(repo.archiveLocation).not.toHaveBeenCalled();
  expect(result.current.error).toMatch(/Reef.*2 active classes/);
  expect(result.current.removing).toBeNull();
});

it("refreshes active counts and keeps the warning when a class was added after the read", async () => {
  const { result } = await mounted();
  repo.archiveLocation.mockResolvedValueOnce({ error: { code: "23514" } });
  const updated = { ...rows[0], active_class_count: 1 };
  repo.fetchLocationPage.mockResolvedValueOnce({ ...page, rows: [updated, rows[1]] });
  await act(async () => { await result.current.remove(rows[0]); });
  expect(repo.archiveLocation).toHaveBeenCalledWith(rows[0].id);
  await waitFor(() => expect(result.current.visible[0]).toEqual(updated));
  expect(repo.fetchLocationPage).toHaveBeenCalledTimes(2);
  expect(result.current.error).toMatch(/Bay.*active class/);
  expect(result.current.busy).toBe(false);
});

it("archives retired-only locations and reloads the filtered list", async () => {
  const { result } = await mounted();
  act(() => result.current.table.change({ filters: { notes: [null] } }));
  await waitFor(() => expect(result.current.table.pending).toBe(false));
  repo.fetchLocationPage.mockResolvedValueOnce({ ...page, rows: [rows[1]], total: 1, scopeTotal: 79 });
  await act(async () => { await result.current.remove(rows[0]); });
  expect(repo.archiveLocation).toHaveBeenCalledWith(rows[0].id);
  await waitFor(() => expect(result.current.visible).toEqual([rows[1]]));
  expect(repo.fetchLocationPage.mock.lastCall?.[0].filters).toEqual({ notes: [null] });
});
