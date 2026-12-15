import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = readFileSync(join(__dirname, "..", "dao", "classes.repo.ts"), "utf8");

const CLASSES_SELECT =
  "id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, capacity, colour, is_active, deactivated_at, coaches(profiles(full_name)), locations(name), class_categories(default_capacity), student_class_enrolments(id, is_active)";

function builderFor(table: string): string {
  const start = SRC.indexOf(`.from("${table}")`);
  expect(start, `.from("${table}") is present`).toBeGreaterThan(-1);
  const rest = SRC.slice(start + 1);
  const next = rest.search(/\.(from|rpc)\(/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("classes dao — load-bearing query shapes (RISK 3 / §7.28 / §7.52)", () => {
  it("loadClasses() carries NO is_active filter (a retired class must load)", () => {
    const builder = builderFor("classes");
    const filters = builder.match(/\.(eq|is|neq|filter)\(\s*["']is_active/g) ?? [];
    expect(filters).toEqual([]);
  });

  it("loadClasses() select is byte-identical to the pinned literal", () => {
    expect(SRC.includes(CLASSES_SELECT)).toBe(true);
  });

  it("the select embeds enrolments only for the count, NOT the roster reads", () => {
    const builder = builderFor("classes");
    expect(builder).toContain("student_class_enrolments(id, is_active)");
    expect(builder).not.toContain("trial_bookings(");
    expect(builder).not.toContain("students(");
  });

  it("student_class_enrolments and trial_bookings are each their OWN .from (§7.52)", () => {
    expect((SRC.match(/\.from\("student_class_enrolments"\)/g) ?? []).length).toBe(1);
    expect((SRC.match(/\.from\("trial_bookings"\)/g) ?? []).length).toBe(1);
  });

  it("loadLocations() carries NO archived_at filter (RISK 6 — picker needs archived)", () => {
    const builder = builderFor("locations");
    const filters = builder.match(/\.(eq|is|neq|filter)\(\s*["']archived_at/g) ?? [];
    expect(filters).toEqual([]);
  });

  it("loadClasses() is limited to ROW_LIMIT so the cap banner can tell a truncated list", () => {
    expect(builderFor("classes")).toMatch(/\.limit\(\s*ROW_LIMIT\s*\)/);
  });

  it("fetchLevels() orders the ladder by sort_order first, then label", () => {
    const orders = [...builderFor("tenant_levels").matchAll(/\.order\(\s*["']([a-z_]+)["']/g)].map((m) => m[1]);
    expect(orders).toEqual(["sort_order", "label"]);
  });
});
