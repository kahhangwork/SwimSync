import { beforeEach, expect, it, vi } from "vitest";

const { calls, from, answer } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const answer = { current: { data: [] as unknown[], count: 0, error: null } };
  const chain: Record<string, unknown> = { then: (resolve: (r: unknown) => void) => resolve(answer.current) };
  for (const name of ["select", "eq", "lte", "order", "range"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  return { calls, answer, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { loadClassTypes, loadPackages, loadTrialRates } from "./classTypes.repo";

beforeEach(() => {
  calls.length = 0;
  answer.current = { data: [], count: 0, error: null };
});

it("reads this business's prices already in force, newest first", async () => {
  await loadTrialRates("t1", "2026-12-24");
  expect(calls).toEqual([["from", "trial_rates"], ["select", "id, category_id, rate", { count: "exact" }], ["eq", "tenant_id", "t1"],
    ["lte", "effective_from", "2026-12-24"], ["order", "effective_from", { ascending: false }], ["order", "id"], ["range", 0, 999]]);
});

it.each([true, false])("reads package prices only when asked to: %s", async (withPrices) => {
  await loadPackages("t1", withPrices);
  expect(String(calls.find(([name]) => name === "select")?.[1]).includes("rate_per_lesson")).toBe(withPrices);
});

it.each([null, 0])("refuses a stored price of %s rather than showing it", async (rate) => {
  answer.current = { data: [{ id: "r1", category_id: "grp", rate }], count: 1, error: null };
  expect((await loadTrialRates("t1", "2026-12-24")).data).toBeNull();
});

it.each([loadClassTypes, (t: string) => loadPackages(t, true), (t: string) => loadTrialRates(t, "2026-12-24")])("refuses a list that came back short", async (load) => {
  answer.current = { data: [], count: 1, error: null };
  const result = await load("t1");
  expect(result.data).toBeNull();
  expect(result.error?.message).toBeTruthy();
});
