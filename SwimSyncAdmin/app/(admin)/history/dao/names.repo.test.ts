import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { fetchNames } from "./names.repo";

let read: Mock;
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => ({ in: (column: string, ids: string[]) => read(table, columns, column, ids) }),
    }),
  },
}));
beforeEach(() => {
  read = vi.fn().mockResolvedValue({ data: [], error: null });
});

it.each([
  ["students", "id, name:full_name"],
  ["classes", "id, name:title"],
  ["coaches", "id, profiles(name:full_name)"],
  ["parents", "id, profiles(name:full_name)"],
  ["profiles", "id, name:full_name"],
  ["tenant_levels", "id, name:label"],
  ["locations", "id, name"],
  ["class_categories", "id, name"],
  ["tenant_roles", "id, name"],
  ["tenants", "id, name:display_name"],
] as const)("reads only the name from %s", async (table, columns) => {
  const name = columns.includes("profiles(") ? { profiles: { name: "Emma" } } : { name: "Emma" };
  read.mockResolvedValue({ data: [{ id: "a", ...name }], error: null });
  expect(await fetchNames({ [table]: ["a", "b"] })).toEqual({ [table]: new Map([["a", "Emma"]]) });
  expect(read.mock.calls).toEqual([[table, columns, "id", ["a", "b"]]]);
});

it("asks for nothing when there is nothing to name", async () => {
  expect(await fetchNames({})).toEqual({});
  expect(read).not.toHaveBeenCalled();
});

it("reads 100 ids at a time, and one failed batch loses only its own names", async () => {
  const ids = Array.from({ length: 201 }, (_, i) => String(i));
  read.mockImplementation(async (_table, _columns, _column, batch: string[]) => batch[0] === "100"
    ? { data: batch.map((id) => ({ id, name: "stale" })), error: { message: "offline" } }
    : { data: batch.map((id) => ({ id, name: `Student ${id}` })), error: null });
  const { students } = await fetchNames({ students: ids });
  expect(read.mock.calls.map(([, , , batch]) => batch.length)).toEqual([100, 100, 1]);
  expect(students?.size).toBe(101);
  expect(students?.get("200")).toBe("Student 200");
  expect(students?.has("100")).toBe(false);
});

it("a read that throws or is refused leaves the other tables named", async () => {
  read.mockImplementation(async (table: string) => {
    if (table === "classes") throw new Error("offline");
    if (table === "locations") return { data: null, error: { code: "42501", message: "permission denied" } };
    return { data: [{ id: "a", name: "Emma" }], error: null };
  });
  expect(await fetchNames({ classes: ["a"], locations: ["a"], students: ["a"] })).toEqual({
    classes: new Map(), locations: new Map(), students: new Map([["a", "Emma"]]),
  });
});

it("a hidden or blank name is no name", async () => {
  read.mockResolvedValue({ data: [{ id: "a", profiles: null }, { id: "b", profiles: { name: " " } }], error: null });
  expect(await fetchNames({ coaches: ["a", "b"] })).toEqual({ coaches: new Map() });
});
