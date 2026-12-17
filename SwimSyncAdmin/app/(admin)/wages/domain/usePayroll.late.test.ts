import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadPayouts: vi.fn() },
  rpc: { generateCoachPayouts: vi.fn(), markPayoutPaid: vi.fn() },
}));
vi.mock("../dao/wages.repo", () => repo);
vi.mock("../dao/wages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePayroll test reached the real supabase client");
});

import { usePayroll } from "./usePayroll";
import type { CoachRow } from "../types";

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
