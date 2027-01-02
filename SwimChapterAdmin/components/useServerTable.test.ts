import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchQuery, ServerPage } from "@/lib/tableQuery";
import { useServerTable } from "./useServerTable";

type Query = SearchQuery<"status", "id", "name" | "reference">;
type Row = { id: string };
const initial: Query = {
  search: "", searchField: "name", filters: {}, sort: { key: "id", dir: "asc" },
  offset: 0, limit: 2,
};
const columns = [{ header: "ID", value: (row: Row) => row.id }];

function page(query: Query, total = 5): ServerPage<Row> {
  const rows = Array.from({ length: total }, (_, index) => ({ id: String(index + 1) }));
  return {
    offset: query.offset, total, scopeTotal: 5, revision: "one",
    rows: rows.slice(query.offset, query.offset + query.limit),
  };
}

function deferredPage() {
  let resolve!: (value: ServerPage<Row>) => void;
  const promise = new Promise<ServerPage<Row>>(done => { resolve = done; });
  return { promise, resolve };
}

async function setup() {
  const fetchPage = vi.fn(async (query: Query) => page(query));
  const choices = vi.fn();
  const { result } = renderHook(() => useServerTable(initial, fetchPage, choices));
  await waitFor(() => expect(result.current.page?.total).toBe(5));
  return { result, fetchPage };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useServerTable", () => {
  it.each<Partial<Query>>([
    { searchField: "reference" },
    { sort: { key: "id", dir: "desc" } },
    { filters: { status: ["open"] } },
    { limit: 1 },
  ])("resets paging after changing %j", async patch => {
    const { result, fetchPage } = await setup();
    await act(async () => result.current.setOffset(2));
    expect(result.current.page?.offset).toBe(2);
    await act(async () => result.current.change(patch));
    expect(fetchPage).toHaveBeenLastCalledWith({ ...initial, ...patch });
    expect(result.current.page?.offset).toBe(0);
  });

  it("hides old rows while debouncing search and ignores the late page", async () => {
    const { result, fetchPage } = await setup();
    vi.useFakeTimers();
    const late = deferredPage();
    fetchPage.mockReturnValueOnce(late.promise);
    act(() => result.current.setOffset(2));
    expect(fetchPage).toHaveBeenLastCalledWith({ ...initial, offset: 2 });
    act(() => result.current.change({ search: "abc" }));
    expect(result.current.query.offset).toBe(0);
    expect(result.current.page).toBeUndefined();
    expect(fetchPage).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(fetchPage).toHaveBeenLastCalledWith({ ...initial, search: "abc" });
    expect(result.current.page?.offset).toBe(0);
    await act(async () => late.resolve(page({ ...initial, offset: 2 })));
    expect(result.current.page?.offset).toBe(0);
    expect(result.current.pending).toBe(false);
  });

  it("refreshes the choice loader when the search debounce settles", async () => {
    const { result } = await setup();
    vi.useFakeTimers();
    act(() => result.current.change({ search: "abc" }));
    expect(result.current.pending).toBe(true);
    const waitingLoader = result.current.loadChoices;
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current.pending).toBe(false);
    expect(result.current.loadChoices).not.toBe(waitingLoader);
  });

  it("reloads the preceding page when deletion empties the last page", async () => {
    const { result, fetchPage } = await setup();
    await act(async () => result.current.setOffset(4));
    expect(result.current.page?.rows).toEqual([{ id: "5" }]);
    fetchPage.mockImplementation(async query => page(query, 4));
    await act(async () => result.current.reload());
    expect(fetchPage.mock.calls.map(([query]) => query.offset)).toEqual([0, 4, 4, 2]);
    expect(result.current.page?.rows).toEqual([{ id: "3" }, { id: "4" }]);
    expect(result.current.total).toBe(4);
    expect(result.current.pending).toBe(false);
  });

  it("reports a failed export without discarding the displayed page", async () => {
    const { result, fetchPage } = await setup();
    const file = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    await act(async () => result.current.setOffset(2));
    fetchPage.mockRejectedValueOnce(new Error("Access denied"));
    await act(async () => result.current.exportAll("rows.csv", columns));
    expect(fetchPage).toHaveBeenLastCalledWith({ ...initial, offset: 0, limit: 1000 });
    expect(result.current.exportNotice).toMatch(/could not export/i);
    expect(result.current.exporting).toBe(false);
    expect(result.current.page?.offset).toBe(2);
    expect(file).not.toHaveBeenCalled();
  });

  it("never downloads a pending export after filters change", async () => {
    const { result, fetchPage } = await setup();
    const file = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const batch = deferredPage();
    fetchPage.mockReturnValueOnce(batch.promise);
    let download!: Promise<void>;
    act(() => { download = result.current.exportAll("rows.csv", columns); });
    expect(result.current.exporting).toBe(true);
    expect(fetchPage).toHaveBeenLastCalledWith({ ...initial, limit: 1000 });
    await act(async () => result.current.setFilters({ status: ["open"] }));
    expect(result.current.query.filters).toEqual({ status: ["open"] });
    await act(async () => {
      batch.resolve(page({ ...initial, limit: 1000 }));
      await download;
    });
    expect(file).not.toHaveBeenCalled();
    expect(result.current.exportNotice).toMatch(/cancelled/i);
    expect(result.current.exporting).toBe(false);
  });
});
