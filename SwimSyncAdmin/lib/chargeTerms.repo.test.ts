import { expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("@/lib/supabase", () => {
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const name of ["select", "eq", "order", "limit"]) chain[name] = (...args) => { db.calls.push([name, ...args]); return chain; };
  chain.maybeSingle = () => ({ data: { id: 1 }, error: null });
  return { supabase: { from: (table: string) => { db.calls.push(table); return chain; } } };
});

import { readEverCharged } from "./chargeTerms.repo";

it("asks whether the school ever had the charge on, not whether it is on now", async () => {
  expect((await readEverCharged("t")).data).toEqual({ id: 1 });
  expect(db.calls).toEqual(["absence_charge_terms", ["select", "id"], ["eq", "tenant_id", "t"], ["eq", "enabled", true], ["limit", 1]]);
});
