import { expect, it, vi } from "vitest";
import { fetchNoClassYetCount } from "./noClassYetCount";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

it("reads the page's whole list size, without the package lookup the empty column would run", async () => {
  rpc.mockResolvedValue({ data: { rows: [{ value: "a", label: "Mia" }], total: 2, scopeTotal: 3 }, error: null });
  const before = rpc.mock.calls.length;
  expect(await fetchNoClassYetCount()).toBe(3);
  expect(rpc.mock.calls.slice(before)).toEqual([["unassigned_table", {
    p_query: { search: "", searchField: "all", filters: {}, sort: { key: "full_name", dir: "asc" }, offset: 0, limit: 1 },
    p_column: "full_name",
  }]]);
});

it.each([
  ["a refusal", () => rpc.mockResolvedValue({ data: null, error: { message: "denied" } })],
  ["a dropped connection", () => rpc.mockRejectedValue(new Error("offline"))],
  ["an answer with no count", () => rpc.mockResolvedValue({ data: {}, error: null })],
])("gives no number after %s", async (_name, answer) => {
  answer();
  expect(await fetchNoClassYetCount()).toBeNull();
});
