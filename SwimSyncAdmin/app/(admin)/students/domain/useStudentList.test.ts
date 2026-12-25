import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

import type { StudentPage, StudentQuery } from "./studentTableContract";

let fetchStudentPage: Mock<(query: StudentQuery) => Promise<StudentPage>>;
vi.mock("../dao/studentPage.rpc", () => ({
  get fetchStudentPage() { return fetchStudentPage; },
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useStudentList test reached the real supabase client");
});

import { useStudentList } from "./useStudentList";

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

function recordingStorage() {
  const store = new Map<string, string>();
  return {
    getItem: vi.fn((k: string) => store.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void store.set(k, v)),
    removeItem: vi.fn((k: string) => void store.delete(k)),
    clear: vi.fn(() => store.clear()),
    key: vi.fn(() => null),
    get length() {
      return store.size;
    },
  };
}

let local = recordingStorage();
let session = recordingStorage();

beforeEach(() => {
  fetchStudentPage = vi.fn<(query: StudentQuery) => Promise<StudentPage>>().mockImplementation(async ({ offset }) => page(offset));
  local = recordingStorage();
  session = recordingStorage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useStudentList — the status filter opens on Active every time and is never persisted", () => {
  it("opens on Active", async () => {
    const { result } = renderHook(() => useStudentList());
    await settle();
    expect(result.current.statusFilter).toBe("Active");
  });

  it("a remount after choosing All opens on Active again, with no browser storage touched", async () => {
    const first = renderHook(() => useStudentList());
    await settle();
    act(() => first.result.current.setStatusFilter("All"));
    expect(first.result.current.statusFilter).toBe("All");
    first.unmount();
    const second = renderHook(() => useStudentList());
    await settle();
    expect(second.result.current.statusFilter).toBe("Active");
    expect(local.getItem).not.toHaveBeenCalled();
    expect(local.setItem).not.toHaveBeenCalled();
    expect(session.getItem).not.toHaveBeenCalled();
    expect(session.setItem).not.toHaveBeenCalled();
  });
});

const defaults: StudentQuery = {
  search: "", searchField: "student", statusFilter: "Active",
  lowOnly: false, unclaimedOnly: false, missedOnly: false, filters: {},
  sort: { key: "class_sort_key", dir: "asc" }, offset: 0, limit: 50,
};

function page(offset: number, total = 101): StudentPage {
  return {
    offset, total, totals: { active: 101, inactive: 3, all: 104 }, unclaimedCount: 7, missedCount: 2,
    rows: Array.from({ length: Math.max(0, Math.min(50, total - offset)) }, (_, i) => ({
      id: String(offset + i), full_name: "Student " + (offset + i),
      date_of_birth: null, gender: null, level_id: null, level_label: null,
      assignment_status: "unassigned", is_active: true, inactivated_at: null,
      parent_id: null, parent_name: "—", classes: [], class_sort_key: null,
      coach_name: null, lessons: 0, postalCodes: [], coverage: null, paymentTag: null, missedInARow: null,
    })),
  };
}

describe("useStudentList server pages", () => {
  it("keeps global totals and unclaimed counts on an empty search result", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    expect(fetchStudentPage).toHaveBeenCalledWith(defaults);
    expect(result.current.students).toHaveLength(50);
    fetchStudentPage.mockResolvedValueOnce({
      ...page(0, 0), totals: { active: 102, inactive: 3, all: 105 }, unclaimedCount: 0,
    });
    act(() => result.current.setSearch("a%,_"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBe(0);
    expect(fetchStudentPage).toHaveBeenLastCalledWith({ ...defaults, search: "a%,_" });
    expect(result.current.students).toEqual([]);
    expect(result.current.totals).toEqual({ active: 102, inactive: 3, all: 105 });
    expect(result.current.unclaimedCount).toBe(0);
    expect(result.current.loadError).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("resets the offset on every criterion, combines them and clears to All", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    let expected = defaults;
    async function change(update: () => void, patch: Partial<StudentQuery>) {
      act(() => result.current.setOffset(50));
      await settle();
      expect(fetchStudentPage).toHaveBeenLastCalledWith({ ...expected, offset: 50 });
      act(update);
      expected = { ...expected, ...patch };
      await waitFor(() => expect(fetchStudentPage).toHaveBeenLastCalledWith(expected));
    }
    const filters: StudentQuery["filters"] = { postal: [null, "001234"], gender: ["female"] };
    const sort = { key: "age", dir: "desc" } as const;
    await change(() => result.current.setStatusFilter("Assigned"), { statusFilter: "Assigned" });
    await change(() => result.current.setSearchField("parent"), { searchField: "parent" });
    await change(() => result.current.setSearch("test"), { search: "test" });
    await change(() => result.current.setMissedOnly(true), { missedOnly: true });
    await change(() => result.current.setMissedOnly(false), { missedOnly: false });
    await change(() => result.current.setLowOnly(true), { lowOnly: true });
    await change(() => result.current.setUnclaimedOnly(true), { unclaimedOnly: true });
    await change(() => result.current.setFilters(filters), { filters });
    await change(() => result.current.setSort(sort), { sort });
    await change(() => result.current.clearAll(), { ...defaults, sort, statusFilter: "All" });
    expect(result.current.search).toBe("");
  });

  it("ignores a previous page resolving after the latest one", async () => {
    let finish!: (page: StudentPage) => void;
    fetchStudentPage.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(useStudentList);
    act(() => result.current.setStatusFilter("All"));
    await settle();
    expect(result.current.total).toBe(101);
    await act(async () => finish({ ...page(0, 0), unclaimedCount: 0 }));
    expect(result.current.total).toBe(101);
    expect(result.current.unclaimedCount).toBe(7);
    expect(result.current.students).toHaveLength(50);
  });

  it("reloads the preceding page when the only row on the last page is deleted", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    act(() => result.current.setOffset(100));
    await settle();
    expect(result.current.students.map((s) => s.id)).toEqual(["100"]);
    fetchStudentPage.mockImplementation(async ({ offset }) => page(offset, 100));
    await act(() => result.current.load());
    await waitFor(() => expect(result.current.students).toHaveLength(50));
    expect(fetchStudentPage).toHaveBeenLastCalledWith({ ...defaults, offset: 50 });
    expect(result.current.query.offset).toBe(50);
    expect(result.current.total).toBe(100);
    expect(result.current.students[0].id).toBe("50");
  });

  it("shows a failed load and recovers on retry", async () => {
    fetchStudentPage.mockRejectedValueOnce(new Error("Load failed"));
    const { result } = renderHook(useStudentList);
    await settle();
    expect(result.current.loadError).toBeTruthy();
    expect(result.current.loading).toBe(false);
    await act(() => result.current.load());
    expect(result.current.loadError).toBeNull();
    expect(result.current.students).toHaveLength(50);
  });
});

function deferPage() {
  let finish!: (page: StudentPage) => void;
  fetchStudentPage.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  return finish;
}

it("keeps students visible during a same-query reload", async () => {
  const { result } = renderHook(useStudentList);
  await settle();
  const before = result.current.students;
  expect(before).toHaveLength(50);
  const finish = deferPage();
  act(() => { void result.current.load(); });
  expect(fetchStudentPage).toHaveBeenCalledTimes(2);
  expect(result.current.students).toEqual(before);
  expect(result.current.loading).toBe(false);
  await act(async () => finish(page(0, 1)));
  expect(result.current.students).toHaveLength(1);
});

it("keeps counts and signals pending during a page turn", async () => {
  const { result } = renderHook(useStudentList);
  await settle();
  expect(result.current).toMatchObject({ total: 101, unclaimedCount: 7 });
  const finish = deferPage();
  act(() => result.current.setOffset(50));
  expect(fetchStudentPage).toHaveBeenLastCalledWith({ ...defaults, offset: 50 });
  expect(result.current).toMatchObject({ total: 101, unclaimedCount: 7, pending: true });
  await act(async () => finish({ ...page(50, 100), unclaimedCount: 6 }));
  expect(result.current).toMatchObject({ total: 100, unclaimedCount: 6, pending: false });
  expect(result.current.students[0].id).toBe("50");
});

describe("useStudentList when the payment tag sort is refused", () => {
  const refused = () => new Error("Access denied", { cause: "42501" });
  const byTag = { key: "payment_tag", dir: "desc" } as const;

  it("goes back to the opening sort and loads the list", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    fetchStudentPage.mockRejectedValueOnce(refused());
    act(() => result.current.setSort(byTag));
    await settle();
    expect(fetchStudentPage.mock.calls.slice(1)).toEqual([[{ ...defaults, sort: byTag }], [defaults]]);
    expect(result.current.query.sort).toEqual(defaults.sort);
    expect(result.current.loadError).toBeNull();
    expect(result.current.students).toHaveLength(50);
  });

  it("asks once more and stops when the list itself is refused", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    fetchStudentPage.mockImplementation(async () => { throw refused(); });
    act(() => result.current.setSort(byTag));
    await settle();
    await settle();
    expect(fetchStudentPage).toHaveBeenCalledTimes(3);
    expect(result.current.loadError).toBe("Access denied");
    expect(result.current.pending).toBe(false);
  });

  it("keeps the sort after any other failure, so Retry asks the same question", async () => {
    const { result } = renderHook(useStudentList);
    await settle();
    fetchStudentPage.mockRejectedValueOnce(new Error("Load failed"));
    act(() => result.current.setSort(byTag));
    await settle();
    expect(result.current.loadError).toBe("Load failed");
    await act(() => result.current.load());
    expect(fetchStudentPage).toHaveBeenLastCalledWith({ ...defaults, sort: byTag });
    expect(result.current.loadError).toBeNull();
  });
});
