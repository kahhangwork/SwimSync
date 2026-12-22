import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc, start } = vi.hoisted(() => {
  const ok = (data: unknown = []) => vi.fn(() => Promise.resolve({ data, error: null as { message: string } | null }));
  return {
    repo: {
      getAuthUser: ok({ user: { id: "u1" } }),
      profileTenant: ok({ tenant_id: "t1" }),
      loadActiveClasses: ok([{ id: "c1", title: "Lane", day_of_week: "saturday", start_time: "09:00:00" }]),
      loadCategories: ok(),
      loadTrialRates: ok(),
      loadBookings: ok(),
      loadAttendance: ok(),
      loadStudents: ok(),
      loadFutureLiveTrial: ok(),
      insertTrialRate: ok(),
    },
    rpc: {
      studentPackageCoverage: ok(),
      bookTrial: ok(),
      addUnclaimedStudent: ok(),
      cancelTrialBooking: ok(),
    },
    start: {
      fetchStartBounds: vi.fn(() => Promise.resolve({ data: null, error: { message: "n/a" } })),
      setEnrolmentStart: vi.fn(() => Promise.resolve({ data: {}, error: null as { message: string } | null })),
    },
  };
});
vi.mock("../dao/trials.repo", () => repo);
vi.mock("../dao/trials.rpc", () => rpc);
vi.mock("@/lib/enrolmentStart.rpc", () => start);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useTrials test reached the real supabase client");
});

import { useTrials } from "./useTrials";

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
const booking = { id: "b1", student_id: "s1", student_name: "Kai", class_id: "c1", class_title: "Mon 9am" } as any;

describe("useTrials.handleConvert", () => {
  it("RISK 13: a future live trial holds the first press — no RPC; the second sends ONE add", async () => {
    repo.loadFutureLiveTrial.mockImplementation(() =>
      Promise.resolve({ data: [{ session_date: "2099-01-01" }], error: null })
    );
    const { result } = renderHook(() => useTrials());
    await settle();
    act(() => result.current.openConvert(booking));
    await settle();
    const n = start.setEnrolmentStart.mock.calls.length;
    await act(() => result.current.handleConvert());
    expect(start.setEnrolmentStart.mock.calls.length).toBe(n);
    expect(result.current.convertError).toContain("still has a trial booked");
    await act(() => result.current.handleConvert());
    expect(start.setEnrolmentStart.mock.calls.slice(n)).toEqual([["s1", "c1", null, "add"]]);
  });

  it("no future trial → one add, today as null", async () => {
    repo.loadFutureLiveTrial.mockImplementation(() => Promise.resolve({ data: [], error: null as { message: string } | null }));
    const { result } = renderHook(() => useTrials());
    await settle();
    act(() => result.current.openConvert(booking));
    await settle();
    const n = start.setEnrolmentStart.mock.calls.length;
    await act(() => result.current.handleConvert());
    expect(start.setEnrolmentStart.mock.calls.slice(n)).toEqual([["s1", "c1", null, "add"]]);
  });
});


it("does not enrol when the future trial check failed", async () => {
  repo.loadFutureLiveTrial.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(() => useTrials());
  await settle();
  act(() => result.current.openConvert(booking));
  await settle();
  const previous = start.setEnrolmentStart.mock.calls.length;
  await act(() => result.current.handleConvert());
  expect(start.setEnrolmentStart.mock.calls.length).toBe(previous);
  expect(result.current.convertBusy).toBe(false);
  expect(result.current.convertError).toBeTruthy();
});

it("refuses to label bookings unmarked after a failed attendance read and supports retry", async () => {
  repo.loadBookings.mockResolvedValueOnce({ data: [{ id: "b1", student_id: "s1", session_date: "2099-01-01" }], error: null });
  repo.loadAttendance.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(() => useTrials());
  await settle();
  expect(result.current.loadFailed).toBe(true);
  expect(result.current.upcoming).toEqual([]);
  await act(() => result.current.retry());
  expect(result.current.loadFailed).toBe(false);
});

it("reports an unsuccessful trial cancellation", async () => {
  rpc.cancelTrialBooking.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(() => useTrials());
  await settle();
  await act(() => result.current.handleCancel("booking"));
  expect(result.current.cancelError).toBeTruthy();
  expect(result.current.cancelling).toBe(false);
});

it("keeps bookings visible while choices or prices fail", async () => {
  repo.loadStudents.mockRejectedValueOnce(new Error("offline"));
  repo.loadTrialRates.mockRejectedValueOnce(new Error("offline"));
  repo.loadBookings.mockResolvedValueOnce({ data: [{ id: "b", student_id: "s", class_id: "c", session_date: "2099-01-01" }], error: null });
  const { result } = renderHook(() => useTrials());
  await settle();
  expect(result.current.loadFailed).toBe(false);
  expect(result.current.upcoming.map(row => row.id)).toEqual(["b"]);
  expect(result.current.pickerFailed).toBe(true);
  expect(result.current.pricesFailed).toBe(true);
  await act(() => result.current.retryPicker());
  await act(() => result.current.retryPrices());
  expect(result.current.upcoming).toHaveLength(1);
  expect(result.current.pickerFailed).toBe(false);
  expect(result.current.pricesFailed).toBe(false);
});

it.each(["", "  "])("makes blank cancellation and price refusals visible (%j)", async message => {
  const refused = async () => ({ data: null, error: { message } });
  rpc.cancelTrialBooking.mockImplementationOnce(refused);
  repo.insertTrialRate.mockImplementationOnce(refused);
  const { result } = renderHook(() => useTrials());
  await settle();
  act(() => result.current.setRateDraft({ category: "20" }));
  await act(() => result.current.handleCancel("booking"));
  await act(() => result.current.handleSaveRate("category"));
  expect(rpc.cancelTrialBooking).toHaveBeenLastCalledWith({ p_booking_id: "booking" });
  expect(result.current.cancelError).toBe("Could not cancel this trial. Reload to check the booking.");
  expect(repo.insertTrialRate).toHaveBeenLastCalledWith(expect.objectContaining({ category_id: "category", rate: 20 }));
  expect(result.current.rateError).toBe("Could not save the trial price. Reload to check the price.");
  expect(result.current.rateDraft.category).toBe("20");
});

it.each(["blank", "offline"])("reports %s booking failures and unlocks", async mode => {
  if (mode === "blank") rpc.bookTrial.mockResolvedValueOnce({ data: null, error: { message: " " } });
  else rpc.bookTrial.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(() => useTrials());
  await settle();
  act(() => {
    result.current.setBookExisting("s1");
    result.current.setBookClass("c1");
    result.current.setBookDate("2099-01-01");
  });
  await act(() => result.current.handleBook());
  expect(rpc.bookTrial).toHaveBeenLastCalledWith(expect.objectContaining({ p_student_id: "s1" }));
  expect(result.current.bookError).toBe("Could not confirm the booking. Reload to check before trying again.");
  expect(result.current.bookBusy).toBe(false);
});

it.each(["blank", "offline"])("reports %s conversion failures and unlocks", async mode => {
  repo.loadFutureLiveTrial.mockResolvedValueOnce({ data: [], error: null });
  if (mode === "blank") start.setEnrolmentStart.mockResolvedValueOnce({ data: {}, error: { message: " " } });
  else start.setEnrolmentStart.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(() => useTrials());
  await settle();
  act(() => result.current.openConvert(booking));
  await settle();
  const previous = start.setEnrolmentStart.mock.calls.length;
  await act(() => result.current.handleConvert());
  expect(start.setEnrolmentStart.mock.calls.length).toBe(previous + 1);
  expect(result.current.convertError).toBe("Could not confirm enrolment. Reload to check before trying again.");
  expect(result.current.convertBusy).toBe(false);
});
