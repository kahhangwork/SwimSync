import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = readFileSync(join(__dirname, "..", "dao", "classes.repo.ts"), "utf8");

function builderFor(table: string): string {
  const start = SRC.indexOf(`.from("${table}")`);
  expect(start, `.from("${table}") is present`).toBeGreaterThan(-1);
  const rest = SRC.slice(start + 1);
  const next = rest.search(/\.(from|rpc)\(/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("classes dao — load-bearing query shapes (RISK 3 / §7.28 / §7.52)", () => {
  it("student_class_enrolments and trial_bookings are each their OWN .from (§7.52)", () => {
    expect((SRC.match(/\.from\("student_class_enrolments"\)/g) ?? []).length).toBe(1);
    expect((SRC.match(/\.from\("trial_bookings"\)/g) ?? []).length).toBe(1);
  });

  it("loadLocations() carries NO archived_at filter (RISK 6 — picker needs archived)", () => {
    const builder = builderFor("locations");
    const filters = builder.match(/\.(eq|is|neq|filter)\(\s*["']archived_at/g) ?? [];
    expect(filters).toEqual([]);
  });

  it("fetchLevels() orders the ladder by sort_order first, then label", () => {
    const orders = [...builderFor("tenant_levels").matchAll(/\.order\(\s*["']([a-z_]+)["']/g)].map((m) => m[1]);
    expect(orders).toEqual(["sort_order", "label"]);
  });
});
