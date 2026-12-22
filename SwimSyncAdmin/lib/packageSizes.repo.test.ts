import { beforeEach, expect, it, vi } from "vitest";

type Answer = { data: unknown[] | null; count: number | null; error: { message: string } | null };
const db = vi.hoisted(() => ({ reads: [] as unknown[], answers: {} as Record<string, unknown> }));
vi.mock("@/lib/supabase", () => {
  const read = (name: string, ...args: unknown[]) => {
    const calls: unknown[] = [name, ...args];
    db.reads.push(calls);
    const chain = {
      select: (...a: unknown[]) => { calls.push(...a); return chain; },
      eq: (...a: unknown[]) => { calls.push(...a); return chain; },
      in: (...a: unknown[]) => { calls.push(...a); return chain; },
      order: (...a: unknown[]) => { calls.push(...a); return chain; },
      range: () => chain,
      then: (resolve: (value: unknown) => void) => resolve(db.answers[name]),
    };
    return chain;
  };
  return { supabase: { from: read, rpc: read } };
});

import { readPackageSizes } from "./packageSizes.repo";

const answer = (...data: unknown[]): Answer => ({ data, count: data.length, error: null });
const balance = { parent_package_id: "a", parent_id: "p", tenant_id: "t", category_id: null, expires_on: null,
  lesson_count: 10, live_lessons_remaining: 7 };
const term = { id: "a", student_id: null, start_date: "2026-01-01" };

beforeEach(() => {
  db.reads = [];
  db.answers = { package_live_balances: answer(balance), parent_packages: answer(term) };
});

it("joins each active balance to its child and start date", async () => {
  expect(await readPackageSizes(["p"])).toEqual([{ id: "a", parentId: "p", tenantId: "t", studentId: null, categoryId: null,
    startsOn: "2026-01-01", expiresOn: null, bought: 10, left: 7 }]);
  expect(db.reads).toEqual([
    ["package_live_balances", {}, { count: "exact" }, "parent_id", ["p"], "parent_package_id"],
    ["parent_packages", "id, student_id, start_date", { count: "exact" }, "status", "active", "parent_id", ["p"], "id"],
  ]);
});

it.each([
  ["a failed balance read", { package_live_balances: { data: null, count: null, error: { message: "Denied" } } }],
  ["a failed package read", { parent_packages: { data: null, count: null, error: { message: "Denied" } } }],
  ["a balance without its package", { parent_packages: answer({ ...term, id: "b" }) }],
  ["a balance without a size", { package_live_balances: answer({ ...balance, lesson_count: null }) }],
  ["a balance without a remainder", { package_live_balances: answer({ ...balance, live_lessons_remaining: null }) }],
  ["a broken expiry date", { package_live_balances: answer({ ...balance, expires_on: undefined }) }],
  ["a package without a start date", { parent_packages: answer({ ...term, start_date: null }) }],
])("refuses %s", async (_, patch) => {
  Object.assign(db.answers, patch);
  await expect(readPackageSizes(["p"])).rejects.toThrow();
});
