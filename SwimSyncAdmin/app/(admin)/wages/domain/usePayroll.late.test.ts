import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadLessonSessions: vi.fn(), loadPayouts: vi.fn(), loadSessionCoaches: vi.fn(), loadClassShadowCoaches: vi.fn(), loadSessionCoachAbsences: vi.fn() },
  rpc: { lessonPaidAs: vi.fn(), generateCoachPayouts: vi.fn(), markPayoutPaid: vi.fn() },
}));
vi.mock("../dao/wages.repo", () => repo);
vi.mock("../dao/wages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePayroll test reached the real supabase client");
});

import { usePayroll } from "./usePayroll";
import type { CoachRow } from "../types";

beforeEach(() => { vi.resetAllMocks(); });

const coaches = [{ id: "k1", name: "Ann" }] as CoachRow[];
const payout = (period: string) => ({
  data: [{ id: `p-${period}`, coach_id: "k1", gross_amount: "0", status: "draft", coach_payout_items: [] }],
  error: null,
});

it("payroll run for one month never fills the table after the month was changed", async () => {
  let ran: (v: { error: null }) => void = () => {};
  repo.loadPayouts.mockImplementation(async (_tenant: string, period: string) => payout(period));
  rpc.generateCoachPayouts.mockImplementation(() => new Promise((r) => { ran = r; }));
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, () => {}));
  await act(async () => result.current.setPeriod("2026-10-01"));

  let running: Promise<void> = Promise.resolve();
  act(() => {
    running = result.current.handleRun();
  });
  await act(async () => result.current.setPeriod("2026-11-01"));
  await act(async () => {
    ran({ error: null });
    await running;
  });

  expect(result.current.payouts.map((p) => p.id)).toEqual(["p-2026-11-01"]);
  expect(result.current.loadingPayouts).toBe(false);
});

it("does not publish incomplete cover labels or allow paying an inconsistent amount", async () => {
  const row = payout("sample").data[0];
  const item = { id: "item", lesson_session_id: "session", class_title: "Test", session_date: "2026-11-01",
    basis: "flat", minutes: null, amount: 10, is_adjustment: false, original_period: null };
  repo.loadPayouts.mockResolvedValue({ data: [{ ...row, coach_payout_items: [item] }], error: null });
  const empty = { data: [], error: null };
  repo.loadSessionCoaches.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } }).mockResolvedValue(empty);
  repo.loadLessonSessions.mockResolvedValue({ data: [{ id: "session", class_id: "class", session_date: item.session_date }], error: null });
  repo.loadClassShadowCoaches.mockResolvedValue(empty);
  repo.loadSessionCoachAbsences.mockResolvedValue(empty);
  rpc.markPayoutPaid.mockResolvedValue({ error: null });
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, () => {}));
  await waitFor(() => expect(result.current.loadError).toBeTruthy());
  expect(result.current.payouts).toEqual([]);
  await act(async () => { await result.current.retry(); });
  expect(result.current.payouts[0].grossOk).toBe(false);
  expect(repo.loadSessionCoaches).toHaveBeenCalledWith("t1", ["session"]);
  expect(repo.loadSessionCoachAbsences).toHaveBeenCalledWith("t1", ["session"]);
  expect(repo.loadClassShadowCoaches).toHaveBeenCalledWith("t1", ["class"]);
  await act(async () => { await result.current.handleMarkPaid(row.id); });
  expect(rpc.markPayoutPaid).not.toHaveBeenCalled();
});

it("labels the day a shadow took over the class as their own lesson, and the last day of an ordinary shadow as shadowing", async () => {
  const row = payout("sample").data[0];
  const item = (n: number) => ({ id: `item-${n}`, lesson_session_id: `s${n}`, class_title: "Test", session_date: "2026-11-01",
    basis: "flat", minutes: null, amount: 10, is_adjustment: false, original_period: null });
  const list = (data: unknown[]) => ({ data, error: null });
  repo.loadPayouts.mockResolvedValue(list([{ ...row, gross_amount: 20, coach_payout_items: [item(1), item(2)] }]));
  repo.loadSessionCoaches.mockResolvedValue(list([]));
  repo.loadSessionCoachAbsences.mockResolvedValue(list([]));
  repo.loadLessonSessions.mockResolvedValue(list([1, 2].map(n => ({ id: `s${n}`, class_id: `c${n}`, session_date: "2026-11-01" }))));
  repo.loadClassShadowCoaches.mockResolvedValue(list([1, 2].map(n => ({ class_id: `c${n}`, coach_id: "k1", effective_from: "2026-10-01", effective_to: "2026-11-01" }))));
  rpc.lessonPaidAs.mockImplementation(async (lesson: string) => ({ data: lesson === "s1" ? "terms" : "shadow", error: null }));
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, () => {}));
  await waitFor(() => expect(result.current.payouts).toHaveLength(1));
  expect(Object.fromEntries(result.current.payouts[0].lines.map(l => [l.lesson_session_id, l.kind]))).toEqual({ s1: "ordinary", s2: "shadow" });
});

it.each(["mark", "run"])("releases busy and clears stale actions on an unconfirmed %s", async action => {
  const busy = vi.fn();
  const message = vi.fn();
  repo.loadPayouts.mockResolvedValue(payout("valid"));
  const send = action === "mark" ? rpc.markPayoutPaid : rpc.generateCoachPayouts;
  send.mockRejectedValueOnce(new Error("lost"));
  const { result } = renderHook(() => usePayroll("t1", coaches, busy, message));
  await waitFor(() => expect(result.current.payouts).toHaveLength(1));
  await act(async () => {
    if (action === "mark") await result.current.handleMarkPaid("p-valid");
    else await result.current.handleRun();
  });
  expect(busy.mock.lastCall).toEqual([false]);
  expect(result.current.payouts).toEqual([]);
  expect(result.current.loadError).toBeTruthy();
});

it("keeps a payout open when the same coach roster arrives again", async () => {
  repo.loadPayouts.mockResolvedValue(payout("open"));
  const { result, rerender } = renderHook((list: CoachRow[]) => usePayroll("t1", list, () => {}, () => {}), { initialProps: coaches });
  await waitFor(() => expect(result.current.payouts).toHaveLength(1));
  act(() => result.current.setExpanded("p-open"));
  rerender([{ ...coaches[0] }]);
  await waitFor(() => expect(result.current.loadingPayouts).toBe(false));
  expect(result.current.expanded).toBe("p-open");
});

it("refuses every payout when one belongs to a coach missing from the roster", async () => {
  repo.loadPayouts.mockResolvedValue({ data: [...payout("ok").data, { ...payout("odd").data[0], coach_id: "k2" }], error: null });
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, () => {}));
  await waitFor(() => expect(result.current.loadError).toBe("Missing coach for this payout."));
  expect(result.current.payouts).toEqual([]);
});

it("allows the server to rebuild a failed month but blocks paying until recovery", async () => {
  repo.loadPayouts.mockResolvedValueOnce({ error: { message: "unavailable" }, data: null }).mockResolvedValue(payout("ok"));
  rpc.generateCoachPayouts.mockResolvedValue({ error: null });
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, () => {}));
  await waitFor(() => expect(result.current.loadError).toBeTruthy());
  await act(async () => { await result.current.handleMarkPaid("p-ok"); });
  expect(rpc.markPayoutPaid).not.toHaveBeenCalled();
  await act(async () => { await result.current.handleRun(); });
  expect(rpc.generateCoachPayouts).toHaveBeenCalledOnce();
  expect(result.current.loadError).toBeNull();
});

it.each(["mark", "run"])("requires a fresh read after a resolved transport error on %s", async action => {
  const busy = vi.fn();
  repo.loadPayouts.mockResolvedValue(payout("valid"));
  const send = action === "mark" ? rpc.markPayoutPaid : rpc.generateCoachPayouts;
  send.mockResolvedValueOnce({ status: 0, error: { message: "Failed to fetch" } });
  const { result } = renderHook(() => usePayroll("t1", coaches, busy, () => {}));
  await waitFor(() => expect(result.current.payouts).toHaveLength(1));
  await act(async () => {
    if (action === "mark") await result.current.handleMarkPaid("p-valid");
    else await result.current.handleRun();
  });
  expect(busy.mock.lastCall).toEqual([false]);
  expect(result.current.payouts).toEqual([]);
  expect(result.current.loadError).toMatch(/retry/i);
  await act(async () => { await result.current.handleMarkPaid("p-valid"); });
  expect(rpc.markPayoutPaid).toHaveBeenCalledTimes(action === "mark" ? 1 : 0);
  expect(send).toHaveBeenCalledOnce();
  await act(async () => { await result.current.retry(); });
  expect(result.current.payouts).toHaveLength(1);
});

it("marks paid the amount on screen, and shows the new one when it was calculated again", async () => {
  const messages: (string | null)[] = [];
  const amount = (n: number) => ({ data: [{ ...payout("x").data[0], gross_amount: String(n), coach_payout_items: [
    { id: "i", lesson_session_id: "s", class_title: "T", session_date: "2026-11-01", basis: "flat", minutes: null, amount: n, is_adjustment: false, original_period: null }] }], error: null });
  const empty = { data: [], error: null };
  repo.loadPayouts.mockResolvedValueOnce(amount(120)).mockResolvedValue(amount(60));
  repo.loadSessionCoaches.mockResolvedValue(empty);
  repo.loadLessonSessions.mockResolvedValue(empty);
  repo.loadClassShadowCoaches.mockResolvedValue(empty);
  repo.loadSessionCoachAbsences.mockResolvedValue(empty);
  rpc.markPayoutPaid.mockResolvedValue({ error: { message: "The pay was calculated again. Check the new amount." }, status: 400 });
  const { result } = renderHook(() => usePayroll("t1", coaches, () => {}, (m) => { messages.push(m); }));
  await waitFor(() => expect(result.current.payouts[0]?.gross_amount).toBe(120));
  await act(async () => { await result.current.handleMarkPaid("p-x"); });
  expect(rpc.markPayoutPaid.mock.calls).toEqual([[{ p_payout_id: "p-x", p_expected: 120 }]]);
  expect(result.current.payouts[0].gross_amount).toBe(60);
  expect(messages.at(-1)).toBe("Could not mark paid: The pay was calculated again. Check the new amount.");
});
