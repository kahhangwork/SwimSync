import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    loadActiveClasses: vi.fn(),
    loadBookings: vi.fn(),
    loadStudents: vi.fn(),
    loadOffScheduleSessions: vi.fn(),
    loadAttendance: vi.fn(),
    loadParentLinks: vi.fn(),
    loadPackageChildren: vi.fn(),
  },
  rpc: { packageLiveBalances: vi.fn(), bookMakeup: vi.fn(), cancelMakeupBooking: vi.fn() },
}));
vi.mock("../dao/makeups.repo", () => repo);
vi.mock("../dao/makeups.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useMakeups test reached the real supabase client");
});

import { useMakeups } from "./useMakeups";

const never = () => new Promise<never>(() => {});

beforeEach(() => {
  repo.loadActiveClasses.mockResolvedValue({ data: [], error: null });
  repo.loadBookings.mockResolvedValue({ data: [], error: null });
  repo.loadOffScheduleSessions.mockResolvedValue({ data: [], error: null });
  repo.loadStudents.mockResolvedValue({
    data: [
      {
        id: "s1",
        full_name: "Ben Tan",
        is_active: true,
        student_class_enrolments: [{ is_active: true, classes: { id: "c1", title: "Sat 9am", category_id: "cat" } }],
      },
    ],
    error: null,
  });
  repo.loadParentLinks.mockImplementation(never);
  repo.loadPackageChildren.mockImplementation(never);
  rpc.packageLiveBalances.mockImplementation(never);
  rpc.bookMakeup.mockResolvedValue({ error: null });
});

describe("useMakeups: the expiry advisory never holds up the page", () => {
  it("with the parent-link and package reads hung, loading ends and a make-up can be booked", async () => {
    const links = repo.loadParentLinks.mock.calls.length;
    const balances = rpc.packageLiveBalances.mock.calls.length;
    const books = rpc.bookMakeup.mock.calls.length;
    const h = renderHook(() => useMakeups());
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    expect(repo.loadParentLinks.mock.calls.slice(links)).toContainEqual([["s1"]]);
    expect(rpc.packageLiveBalances.mock.calls.length - balances).toBeGreaterThan(0);
    expect(h.result.current.kidMatches.map((k) => k.id)).toEqual(["s1"]);
    act(() => {
      h.result.current.setBookKid("s1");
      h.result.current.setBookClass("c2");
      h.result.current.setBookDate("2026-12-20");
    });
    expect(h.result.current.expiryWarning).toBeNull();
    await act(() => h.result.current.handleBook());
    expect(rpc.bookMakeup.mock.calls.slice(books)).toContainEqual([{
      p_class_id: "c2",
      p_session_date: "2026-12-20",
      p_student_id: "s1",
      p_home_class_id: "c1",
    }]);
    expect(h.result.current.bookError).toBeNull();
  });
});
