import { beforeEach, expect, it, vi } from "vitest";

const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));
vi.mock("@/lib/supabase", () => {
  const chain: object = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return undefined;
      return (...args: unknown[]) => {
        log.push([String(prop), ...args]);
        return chain;
      };
    },
  });
  return { supabase: chain };
});

import * as repo from "./setup.repo";

beforeEach(() => void (log.length = 0));

it("counts only what is in use, for this business", async () => {
  await Promise.all([
    repo.countLocations("t1"), repo.countCoaches("t1"), repo.countClasses("t1"),
    repo.countPackages("t1"), repo.countFamilies("t1"),
  ]);
  expect(log.filter((c) => c[0] === "eq" && c[1] === "tenant_id")).toHaveLength(5);
  expect(log.filter((c) => c[0] === "is")).toEqual([["is", "archived_at", null], ["is", "disabled_at", null]]);
  expect(log.filter((c) => c[1] === "is_active")).toHaveLength(3);
});

it("counts class types whose trial price has started", async () => {
  await repo.countPricedClassTypes("t1", "2026-12-22");
  expect(log).toContainEqual(["select", "id, trial_rates!inner(id)", { count: "exact", head: true }]);
  expect(log).toContainEqual(["lte", "trial_rates.effective_from", "2026-12-22"]);
});
