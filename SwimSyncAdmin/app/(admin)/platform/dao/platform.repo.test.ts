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

import {
  activeClassesForStudent,
  childrenOfParents,
  parentsWithAnotherChildAt,
  searchFamilyMemberships,
} from "./platform.repo";

const NO_SUCH_PARENT = "00000000-0000-0000-0000-000000000000";

describe("platform.repo query shapes", () => {
  beforeEach(() => {
    log.length = 0;
  });

  it("childrenOfParents with no matched parents sends the impossible-uuid sentinel, never an empty .in()", () => {
    childrenOfParents([]);
    const ins = log.filter((c) => c[0] === "in");
    expect(ins).toEqual([["in", "parent_id", [NO_SUCH_PARENT]]]);
  });

  it("childrenOfParents with matched parents filters on exactly those ids", () => {
    childrenOfParents(["p1", "p2"]);
    expect(log.filter((c) => c[0] === "in")).toEqual([["in", "parent_id", ["p1", "p2"]]]);
  });

  it("activeClassesForStudent reads only the child's ACTIVE enrolments, with the class title", async () => {
    await activeClassesForStudent("s1");
    expect(log.filter((c) => c[0] === "eq")).toEqual([
      ["eq", "student_id", "s1"],
      ["eq", "is_active", true],
    ]);
    expect(log.find((c) => c[0] === "select")![1]).toBe("id, classes(title)");
  });

  it("parentsWithAnotherChildAt counts only ACTIVE children at that business, never the one moving", async () => {
    await parentsWithAnotherChildAt("old", ["p1", "p2"], "s1");
    expect(log.find((c) => c[0] === "select")![1]).toMatch(/\bstudents!inner\(/);
    expect(log.filter((c) => ["in", "neq", "eq"].includes(c[0] as string))).toEqual([
      ["in", "parent_id", ["p1", "p2"]],
      ["neq", "student_id", "s1"],
      ["eq", "students.tenant_id", "old"],
      ["eq", "students.is_active", true],
    ]);
  });

  it("searchFamilyMemberships inner-joins BOTH parents and profiles so the name-or-email filter restricts the memberships", () => {
    searchFamilyMemberships("smith");
    const select = log.find((c) => c[0] === "select")![1] as string;
    expect(select).toMatch(/\bparents!inner\(/);
    expect(select).toMatch(/\bprofiles!inner\(/);
    const or = log.find((c) => c[0] === "or")!;
    expect(or[2]).toEqual({ referencedTable: "parents.profiles" });
    expect(String(or[1])).toContain("smith");
  });
});
