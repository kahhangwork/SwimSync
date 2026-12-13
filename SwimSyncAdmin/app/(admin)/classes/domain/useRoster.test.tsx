import { describe, it, expect, vi } from "vitest";
import { renderHook, act, render, screen } from "@testing-library/react";

const { rpc, repo } = vi.hoisted(() => ({
  rpc: { studentPackageCoverage: vi.fn() },
  repo: { loadEnrolments: vi.fn(), loadUpcomingBookings: vi.fn() },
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
    rpc.studentPackageCoverage.mockResolvedValue({ data: [], error: null });
    repo.loadEnrolments.mockResolvedValue({ data: null, error: { message: "permission denied for table students" } });
    repo.loadUpcomingBookings.mockResolvedValue({ data: [], error: null });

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
    rpc.studentPackageCoverage.mockResolvedValue({ data: [], error: null });
    repo.loadEnrolments.mockResolvedValue({ data: [], error: null });
    repo.loadUpcomingBookings.mockResolvedValue({ data: null, error: { message: "bookings 500" } });

    const { result } = renderHook(() => useRoster([{ id: "c1" } as never]));
    await act(() => result.current.loadRoster());

    expect(result.current.rosterError).toBe("bookings 500");
  });
});
