import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "is"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => ({ data: { id: "t1" }, error: null });
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { removeNumber } from "./payNow.repo";

beforeEach(() => { calls.length = 0; });

it("removes a number only while both numbers are still the ones the warning named", async () => {
  await removeNumber("t1", "uen", { uen: "T08LL1234A", mobile: "91112222" });
  expect(calls).toEqual([["from", "tenants"], ["update", { paynow_uen: null }], ["eq", "id", "t1"],
    ["eq", "paynow_uen", "T08LL1234A"], ["eq", "paynow_mobile", "91112222"], ["select", "id"]]);
  calls.length = 0;
  await removeNumber("t1", "mobile", { uen: null, mobile: "91112222" });
  expect(calls).toEqual([["from", "tenants"], ["update", { paynow_mobile: null }], ["eq", "id", "t1"],
    ["is", "paynow_uen", null], ["eq", "paynow_mobile", "91112222"], ["select", "id"]]);
});
