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
    loadPackageTerms: vi.fn(),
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
  vi.resetAllMocks();
  repo.loadActiveClasses.mockResolvedValue({ data: [
    { id: "c2", title: "Host", day_of_week: "sunday", start_time: "09:00:00", category_id: "cat" },
  ], error: null });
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
  repo.loadPackageTerms.mockImplementation(never);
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
    expect(h.result.current.checkingExpiry).toBe(true);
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

const row = { id: "guest", student_id: "s1", session_date: "2099-01-01", class_id: "c2" };

it("does not mark a booking unmarked after failed attendance reads", async () => {
  repo.loadBookings.mockResolvedValue({ data: [row] });
  repo.loadAttendance.mockResolvedValueOnce({ data: null, error: { message: "offline" } }).mockResolvedValue({ data: [] });
  const { result } = renderHook(useMakeups);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadFailed).toBe(true);
  expect(result.current.upcoming).toEqual([]);
  await act(async () => { await result.current.retry(); });
  expect(result.current.upcoming[0].class_id).toBe("c2");
  expect(repo.loadAttendance).toHaveBeenCalledWith([row]);
});

it("keeps booking rows independent of the picker and package advice", async () => {
  repo.loadBookings.mockResolvedValue({ data: [row] });
  repo.loadAttendance.mockResolvedValue({ data: [] });
  repo.loadStudents.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
  rpc.packageLiveBalances.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(useMakeups);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.upcoming).toHaveLength(1);
  expect(result.current.pickerFailed).toBe(true);
  await act(async () => { await result.current.retryPicker(); });
  expect(result.current.pickerFailed).toBe(false);
  await waitFor(() => expect(result.current.advisoryFailed).toBe(true));
  expect(result.current.kidMatches.map(k => k.id)).toEqual(["s1"]);
});

it("keeps booking errors visible and releases busy after lost requests", async () => {
  rpc.bookMakeup.mockRejectedValueOnce(new Error("offline"));
  rpc.cancelMakeupBooking.mockResolvedValueOnce({ error: { message: " " } });
  const { result } = renderHook(useMakeups);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => {
    result.current.setBookKid("s1");
    result.current.setBookClass("c2");
    result.current.setBookDate("2099-01-01");
  });
  await act(async () => { await result.current.handleBook(); });
  expect(result.current.bookBusy).toBe(false);
  expect(result.current.bookError).toMatch(/check/i);
  await act(async () => { await result.current.handleCancel("guest"); });
  expect(result.current.cancelError).toMatch(/check/i);
  expect(result.current.cancelling).toBe(false);
});

it("never submits a dismissed draft with a newly substituted home after cancellation", async () => {
  const { result } = renderHook(useMakeups);
  await waitFor(() => expect(result.current.pickerLoading).toBe(false));
  act(() => {
    result.current.setBookOpen(true);
    result.current.setBookKid("s1");
    result.current.setBookHome("c1");
    result.current.setBookClass("c2");
    result.current.setBookDate("2099-01-01");
  });
  expect([result.current.bookKid, result.current.bookHome, result.current.bookClass, result.current.bookDate]).toEqual(["s1", "c1", "c2", "2099-01-01"]);
  act(() => result.current.setBookOpen(false));
  repo.loadStudents.mockResolvedValueOnce({ data: [{
    id: "s1", full_name: "Child", is_active: true,
    student_class_enrolments: [{ is_active: true, classes: { id: "c3", title: "Other", category_id: "cat" } }],
  }] });
  rpc.cancelMakeupBooking.mockResolvedValueOnce({ error: null });
  await act(async () => { await result.current.handleCancel("guest"); });
  expect(result.current.kidMatches[0].home_classes[0].id).toBe("c3");
  act(() => result.current.setBookOpen(true));
  await act(async () => { await result.current.handleBook(); });
  expect(rpc.bookMakeup).not.toHaveBeenCalled();
  expect([result.current.bookKid, result.current.bookHome, result.current.bookClass, result.current.bookDate]).toEqual(["", "", "", ""]);
});

const squad = (id: string, title: string, day_of_week: string) =>
  ({ id, title, day_of_week, start_time: "09:00:00", category_id: "cat" });

it("labels repeated home and host titles, saves the chosen IDs and refuses identical classes", async () => {
  repo.loadActiveClasses.mockResolvedValue({ data: [
    squad("h1", "Host", "sunday"), squad("h2", "Host", "monday"), squad("t1", "Twin", "friday"), squad("t2", "Twin", "friday"),
  ], error: null });
  repo.loadStudents.mockResolvedValue({ data: [{
    id: "s1", full_name: "Ben", is_active: true,
    student_class_enrolments: ["friday", "tuesday"].map((day, i) => ({ is_active: true, classes: squad(`c${i}`, "Home", day) })),
  }], error: null });
  const { result } = renderHook(useMakeups);
  await waitFor(() => expect(result.current.pickerLoading).toBe(false));
  act(() => {
    result.current.setBookKid("s1");
    result.current.setBookHome("c0");
    result.current.setBookClass("t1");
    result.current.setBookDate("2099-01-01");
  });
  expect(result.current.homeOptions.map(c => [c.id, c.label])).toEqual([
    ["c1", "Home · Tue 9:00 AM"], ["c0", "Home · Fri 9:00 AM"],
  ]);
  expect(result.current.hostOptions.map(c => [c.id, c.label, c.ambiguous])).toEqual([
    ["h2", "Host · Mon 9:00 AM", false], ["h1", "Host · Sun 9:00 AM", false],
    ["t1", "Twin · Fri 9:00 AM", true], ["t2", "Twin · Fri 9:00 AM", true],
  ]);
  await act(() => result.current.handleBook());
  expect(rpc.bookMakeup).not.toHaveBeenCalled();
  expect(result.current.bookError).toMatch(/identical/);
  act(() => result.current.setBookClass("h1"));
  await act(() => result.current.handleBook());
  expect(rpc.bookMakeup).toHaveBeenCalledExactlyOnceWith({
    p_class_id: "h1", p_session_date: "2099-01-01", p_student_id: "s1", p_home_class_id: "c0",
  });
});

it("shows which of two same-name children is booked, even when the other has no booking", async () => {
  const kid = (id: string, date_of_birth: string | null) => ({ id, full_name: "Ethan Tan", date_of_birth, is_active: true });
  repo.loadStudents.mockResolvedValue({ data: [kid("s1", "2019-02-03"), kid("s2", null)], error: null });
  repo.loadAttendance.mockResolvedValue({ data: [], error: null });
  repo.loadBookings.mockResolvedValue({ data: ["2000-01-01", "2099-01-01"].map(session_date =>
    ({ id: session_date, student_id: "s1", session_date, students: kid("s1", "2019-02-03") })), error: null });
  const { result } = renderHook(() => useMakeups());
  await waitFor(() => expect(result.current.upcoming.map(b => b.student_name)).toEqual(["Ethan Tan · born 3 Feb 2019"]));
  expect(result.current.past.map(b => [b.id, b.student_name])).toEqual([["2000-01-01", "Ethan Tan · born 3 Feb 2019"]]);
});
