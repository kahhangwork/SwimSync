import { beforeEach, describe, it, expect, vi } from "vitest";
import { renderHook, act, render, screen } from "@testing-library/react";

const { rpc, repo, perms } = vi.hoisted(() => ({
  perms: { levels: { packages: "none" } },
  rpc: { studentPackageCoverage: vi.fn() },
  repo: { loadEnrolments: vi.fn(), loadUpcomingBookings: vi.fn() },
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ status: "ready", tenantId: "t1", perms }),
}));
vi.mock("../dao/classes.rpc", () => rpc);
vi.mock("../dao/classes.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useRoster } from "./useRoster";
import { RosterDrawer } from "../ui/RosterDrawer";

const noop = () => {};
const cls = {
  id: "c1", title: "Sun 9am", day_of_week: "sunday", start_time: "09:00",
  end_time: "09:45", location_name: "Pool", coach_id: "k1",
} as never;

describe("useRoster — a failed roster read says so (§7.52)", () => {
  it("an enrolment read error is the drawer's message, not an empty class", async () => {
    repo.loadEnrolments.mockResolvedValue({ data: null, count: null, error: { message: "permission denied for table students" } });

    const { result } = renderHook(() => useRoster([{ id: "c1" } as never]));
    await act(() => result.current.loadRoster());

    expect(result.current.rosterError).toBe("permission denied for table students");

    render(
      <RosterDrawer
        {...({
          drawerClass: cls, onClose: noop, rosterError: result.current.rosterError, shadows: [], shadowError: null,
          shadowBusy: false, shadowPick: "", onShadowPick: noop, shadowFrom: "", onShadowFrom: noop,
          onAssignShadow: noop, onEndShadow: noop, coaches: [], covMap: new Map(),
          openRoster: result.current.rosterByClass.get("c1"),
          onChangeStart: noop, onRemove: noop, onRename: noop, onSetLevel: noop,
          levels: [], savingLevelFor: null, levelError: null,
        } as Parameters<typeof RosterDrawer>[0])}
      />
    );
    expect(screen.getByText(/Couldn.t load the roster: permission denied for table students/)).toBeTruthy();
  });

  it("a booking read error is caught the same way", async () => {
    repo.loadUpcomingBookings.mockResolvedValue({ data: null, count: null, error: { message: "bookings 500" } });

    const { result } = renderHook(() => useRoster([{ id: "c1" } as never]));
    await act(() => result.current.loadRoster());

    expect(result.current.rosterError).toBe("bookings 500");
  });
});

function page<T>(rows: T[], from = 0, to = 999) {
  return { data: rows.slice(from, to + 1), count: rows.length, error: null };
}

beforeEach(() => {
  vi.resetAllMocks();
  perms.levels.packages = "none";
  repo.loadEnrolments.mockResolvedValue(page([]));
  repo.loadUpcomingBookings.mockResolvedValue(page([]));
  rpc.studentPackageCoverage.mockResolvedValue(page([]));
});

describe("useRoster", () => {
  it("keeps the roster visible while a later refresh is pending", async () => {
    repo.loadEnrolments.mockResolvedValueOnce(page([{
      id: "e1", student_id: "s1", class_id: "c1", is_active: true, enrolled_at: "2026-01-01",
    }]));
    const { result } = renderHook(() => useRoster([cls]));
    expect(result.current.pending).toBe(true);
    await act(() => result.current.loadRoster());
    expect(result.current.pending).toBe(false);

    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    repo.loadEnrolments.mockReturnValueOnce(pending.then(() => page([])));
    let refresh!: Promise<void>;
    act(() => { refresh = result.current.loadRoster(); });
    expect.soft(result.current.pending).toBe(false);
    expect.soft(result.current.rosterByClass.get("c1")?.enrolled).toMatchObject([{ student_id: "s1" }]);
    await act(async () => {
      finish();
      await refresh;
    });
    expect(result.current.rosterByClass.get("c1")?.enrolled).toEqual([]);
  });

  it("keeps the roster visible if only package coverage fails", async () => {
    perms.levels.packages = "view";
    rpc.studentPackageCoverage.mockResolvedValue({ data: null, count: null, error: { message: "coverage failed" } });
    repo.loadEnrolments.mockResolvedValue(page([{
      id: "e1", student_id: "s1", class_id: "c1", is_active: true, enrolled_at: "2026-01-01",
    }]));
    const { result } = renderHook(() => useRoster([cls]));
    await act(() => result.current.loadRoster());
    expect(result.current.coverageError).toBe(true);
    expect(result.current.rosterError).toBeNull();
    expect(result.current.pending).toBe(false);
    expect(result.current.rosterByClass.get("c1")?.enrolled).toMatchObject([{ student_id: "s1" }]);
  });

  it("skips package coverage without access", async () => {
    const { result } = renderHook(() => useRoster([cls]));
    await act(() => result.current.loadRoster());
    expect(result.current.rosterError).toBeNull();
    expect(rpc.studentPackageCoverage).not.toHaveBeenCalled();
  });

  it("includes the 1001st enrolment, guest and permitted coverage", async () => {
    perms.levels.packages = "view";
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      id: String(i), class_id: i === 1000 ? "c1" : "other", student_id: "s" + i,
      is_active: true, enrolled_at: "2026-01-01", session_date: "2099-01-01",
      parent_id: "p1", tenant_id: "t1", coverage: "package",
    }));
    const guests = rows.map(row => ({ ...row, student_id: "guest" + row.id }));
    repo.loadEnrolments.mockImplementation(async (from, to) => page(rows, from, to));
    repo.loadUpcomingBookings.mockImplementation(async (_, from, to) => page(guests, from, to));
    rpc.studentPackageCoverage.mockImplementation(async (from, to) => page(rows, from, to));

    const { result } = renderHook(() => useRoster([cls]));
    await act(() => result.current.loadRoster());

    expect(result.current.rosterError).toBeNull();
    const roster = result.current.rosterByClass.get("c1");
    expect.soft(roster?.enrolled).toMatchObject([{ student_id: "s1000" }]);
    expect.soft(roster?.trials).toMatchObject([{ student_id: "guest1000" }]);
    expect(result.current.covMap.get("s1000")?.coverage).toBe("package");
  });

  it("ignores a stale response after a newer reload succeeds", async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    repo.loadEnrolments.mockReturnValueOnce(pending.then(() => page([])))
      .mockResolvedValueOnce(page([{
        id: "e1", student_id: "current", class_id: "c1", is_active: true, enrolled_at: "2026-01-01",
      }]));
    const { result } = renderHook(() => useRoster([cls]));
    const stale = result.current.loadRoster();
    await act(() => result.current.loadRoster());
    await act(async () => {
      finish();
      await stale;
    });
    expect(result.current.rosterByClass.get("c1")?.enrolled).toMatchObject([{ student_id: "current" }]);
  });
});
