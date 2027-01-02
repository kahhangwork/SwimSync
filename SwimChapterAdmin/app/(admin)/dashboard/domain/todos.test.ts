import { describe, expect, it } from "vitest";
import { buildTodos, countLowPackages, nameList, type TodoInput } from "./todos";

const none = { count: 0, names: [] };
const quiet: TodoInput = {
  waiting: { unmarked: none, overdue: none, claimed: none, claimedPackages: none, claims: none, unassigned: none, packages: none, misses: none, progress: none },
  billing: { summary: null, failed: false },
  allowed: () => true,
};

describe("buildTodos", () => {
  it("puts families without coverage above marking, billing and early renewal warnings", () => {
    const one = { count: 1, names: [] };
    const result = buildTodos({
      ...quiet, waiting: { ...quiet.waiting, coverage: one, unmarked: one, packages: one,
        holidays: { count: 1, names: ["2027"] } },
      billing: { summary: "December still open", failed: false },
    });
    expect(result.todos.map(t => t.key)).toEqual(["coverage", "unmarked", "billing", "packages", "holidays"]);
    expect(result.todos[0]).toMatchObject({ count: 1, title: "Family without package coverage" });
    expect(result.todos.at(-1)).toMatchObject({ href: "/holidays", detail: "2027" });
  });

  it("distinguishes failed and pending new checks from checks outside the role", () => {
    const input: TodoInput = { ...quiet, waiting: { ...quiet.waiting, coverage: null, holidays: null }, checking: ["holidays"] };
    expect(buildTodos(input)).toEqual({ todos: [], unchecked: ["package coverage"], checking: ["holiday review"] });
    expect(buildTodos({ ...input, allowed: area => area === "billing" })).toEqual({ todos: [], unchecked: [], checking: [] });
  });

  it("lists nothing when nothing waits", () => {
    expect(buildTodos(quiet)).toEqual({ todos: [], unchecked: [], checking: [] });
  });

  it("puts what blocks billing first, and words one and many", () => {
    const { todos } = buildTodos({
      ...quiet,
      waiting: { ...quiet.waiting, unmarked: { count: 1, names: [] }, unassigned: { count: 2, names: ["Ethan", "Noah"] } },
      billing: { summary: "Nov 2026 has not been billed yet", failed: false },
    });
    expect(todos.map((t) => [t.count, t.title])).toEqual([
      [1, "Lesson needs marking"],
      [null, "Billing needs you"],
      [2, "Children with no class"],
    ]);
    expect(todos[2].detail).toBe("Ethan, Noah");
  });

  it("opens each item on its own list, lessons to mark first", () => {
    const one = { count: 1, names: ["Lim"] };
    const { todos } = buildTodos({
      ...quiet,
      waiting: { unmarked: one, overdue: one, claimed: one, claimedPackages: one, claims: one, unassigned: one, packages: one, misses: one, progress: one },
      billing: { summary: "Nov 2026 has not been billed yet", failed: false },
    });
    expect(todos.map((t) => [t.key, t.href])).toEqual([
      ["unmarked", "/lessons?mode=needs"],
      ["billing", "/invoices"],
      ["overdue", "/invoices?status=overdue"],
      ["claimed", "/invoices?status=claimed"],
      ["claimedPackages", "/packages"],
      ["claims", "/claims"],
      ["unassigned", "/unassigned"],
      ["packages", "/packages"],
      ["misses", "/students?missed=2"],
      ["progress", "/progress"],
    ]);
  });

  it("names what it could not check, so a failed read never looks like nothing to do", () => {
    const r = buildTodos({ ...quiet, waiting: { ...quiet.waiting, overdue: null }, billing: { summary: null, failed: true } });
    expect(r.todos).toEqual([]);
    expect(r.unchecked).toEqual(["billing months", "overdue invoices"]);
  });

  it("leaves out, and does not report, what the role cannot see", () => {
    const r = buildTodos({
      waiting: { ...quiet.waiting, overdue: { count: 2, names: ["Lim"] }, claimed: null, claimedPackages: null, packages: null },
      billing: { summary: "Nov 2026 has not been billed yet", failed: false },
      allowed: (area) => area === "operations",
    });
    expect(r).toEqual({ todos: [], unchecked: [], checking: [] });
  });
});

describe("nameList", () => {
  it("names each family once and counts the rest", () => {
    expect(nameList({ count: 2, names: ["Lim", "Lim"] })).toBe("Lim");
    expect(nameList({ count: 5, names: ["A", "B", "C"] })).toBe("A, B, C and 2 more");
  });
});

it("counts a package shared by two children once", () => {
  const row = (low: boolean, packageId: string | null, parentId: string) => ({ low, packageId, parentId });
  expect(countLowPackages([row(true, "k1", "p1"), row(true, "k1", "p1"), row(false, "k2", "p2"), row(true, null, "p3")])).toBe(2);
});

it("names the families who say they paid for a package, only for a role with Packages", () => {
  const input: TodoInput = { ...quiet, waiting: { ...quiet.waiting, claimedPackages: { count: 1, names: ["Mei Ling Tan"] } } };
  expect(buildTodos(input).todos).toEqual([expect.objectContaining({ title: "Package a parent says is paid", detail: "Mei Ling Tan", action: "Check" })]);
  expect(buildTodos({ ...input, allowed: (area) => area !== "packages" }).todos).toEqual([]);
});

it("the progress line comes last, words one and many, and is for Operations only", () => {
  const waiting = (count: number): TodoInput => ({ ...quiet, waiting: { ...quiet.waiting, unassigned: { count: 1, names: ["Ethan"] }, progress: { count, names: [] } } });
  expect(buildTodos(waiting(1)).todos.map((t) => t.title)).toEqual(["Child with no class", "Progress update to check"]);
  expect(buildTodos(waiting(3)).todos.at(-1)).toMatchObject({ count: 3, title: "Progress updates to check", action: "Review", href: "/progress" });
  expect(buildTodos({ ...waiting(3), allowed: (area) => area !== "operations" })).toEqual({ todos: [], unchecked: [], checking: [] });
});

it("a line still being checked is neither done nor failed, and keeps the count it last had", () => {
  const pending = (progress: TodoInput["waiting"]["progress"]) => buildTodos({ ...quiet, waiting: { ...quiet.waiting, progress }, checking: ["progress"] });
  expect(pending(null)).toEqual({ todos: [], unchecked: [], checking: ["progress updates"] });
  expect(pending({ count: 2, names: [] }).todos.map((t) => t.count)).toEqual([2]);
  expect(buildTodos({ ...quiet, checking: ["progress"], allowed: (area) => area !== "operations" }).checking).toEqual([]);
});

it("names the children who missed 2 in a row", () => {
  const waiting = { ...quiet.waiting, misses: { count: 4, names: ["Ava", "Ben", "Cai"] } };
  expect(buildTodos({ ...quiet, waiting }).todos).toEqual([
    expect.objectContaining({ count: 4, title: "Children missed 2 lessons in a row", detail: "Ava, Ben, Cai and 1 more" }),
  ]);
});

it("only a login that runs lessons is told about repeated misses", () => {
  const waiting = { ...quiet.waiting, misses: { count: 2, names: ["Ava", "Ben"] } };
  const keysFor = (area: string) => buildTodos({ ...quiet, waiting, allowed: (a) => a === area }).todos.map((t) => t.key);
  expect([keysFor("operations"), keysFor("billing")]).toEqual([["misses"], []]);
});
