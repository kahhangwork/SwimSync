import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo } = vi.hoisted(() => ({
  repo: {
    fetchStudents: vi.fn(() => Promise.resolve({ data: [], error: null })),
    countStudents: vi.fn((active: boolean) => Promise.resolve({ count: active ? 24 : 3, error: null })),
    fetchAttendanceStudentIds: vi.fn(() => Promise.resolve({ data: [], error: null })),
  },
}));
vi.mock("../dao/students.repo", () => repo);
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
  vi.clearAllMocks();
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

describe("useStudentList — the totals count everyone, whatever the search finds", () => {
  it("asks the server for both counts on every load, so adding a child mid-search moves the total", async () => {
    const { result } = renderHook(() => useStudentList());
    await settle();
    expect(result.current.totals).toEqual({ active: 24, inactive: 3, all: 27 });
    repo.countStudents.mockImplementation((active: boolean) => Promise.resolve({ count: active ? 25 : 3, error: null }));
    act(() => result.current.setSearch("lim"));
    await act(() => result.current.load());
    expect(result.current.students).toHaveLength(0);
    expect(result.current.totals?.active).toBe(25);
  });
});
