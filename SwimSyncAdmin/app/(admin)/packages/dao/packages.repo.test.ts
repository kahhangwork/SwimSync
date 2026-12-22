import { describe, it, expect, vi, beforeEach } from "vitest";


const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          log.push([String(prop), ...args]);
          return chain;
        };
      },
    }
  );
  return { supabase: chain };
});

import { loadManualExtensions, loadPackageEnd, updateProductActive, updateProductSingleChild } from "./packages.repo";
import { renewalCandidates } from "./packages.rpc";

beforeEach(() => {
  log.length = 0;
});

describe("packages money reads", () => {
  it("renewalCandidates calls package_renewal_candidates with no args", () => {
    renewalCandidates();
    expect(log).toEqual([["rpc", "package_renewal_candidates"]]);
  });
});

it.each([
  ["is_active", updateProductActive],
  ["single_child", updateProductSingleChild],
] as const)("requires exactly one updated product for %s", async (field, update) => {
  await update("product", true);
  expect(log).toEqual([
    ["from", "package_products"], ["update", { [field]: true }], ["eq", "id", "product"],
    ["select", "id"], ["single"],
  ]);
});

it("reads one package's end date", async () => {
  await loadPackageEnd("pkg");
  expect(log).toEqual([["from", "parent_packages"], ["select", "expires_on"], ["eq", "id", "pkg"], ["single"]]);
});

it("reads manual extensions for the whole page in one ordered query", async () => {
  await expect(loadManualExtensions(["a", "b"])).rejects.toThrow();
  expect(log).toEqual([
    ["from", "package_extension_events"],
    ["select", "id, parent_package_id, delta_days, reason, created_at", { count: "exact" }],
    ["eq", "kind", "manual"], ["in", "parent_package_id", ["a", "b"]],
    ["order", "created_at"], ["order", "id"], ["range", 0, 999],
  ]);
});
