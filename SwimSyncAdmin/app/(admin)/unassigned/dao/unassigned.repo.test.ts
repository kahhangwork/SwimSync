import { expect, it, vi } from "vitest";
import { fetchQueuePage, fetchQueueChoices } from "./unassigned.repo";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const id = "16800000-0000-0000-0000-000000000001";
const row = { id, full_name: "Twin", parent_name: "Guardian", coverage: null };
const query = { search: "%_,", searchField: "all" as const, sort: { key: "full_name" as const, dir: "asc" as const },
  offset: 0, limit: 50, filters: { full_name: [id] } };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 9, revision: "a".repeat(64),
  summary: { canSeePayment: false } };

it("uses the same literal search and filters for students and parent choices", async () => {
  const choices = { ...page, rows: [{ value: id, label: "Guardian" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchQueuePage(query)).toEqual(page);
  expect(await fetchQueueChoices(query, "parent_name")).toEqual(choices);
  expect(rpc.mock.calls).toEqual(["", "parent_name"].map(p_column => ["unassigned_table", {
    p_query: query, p_column,
  }]));
});

it.each([{ id: "" }, { parent_name: null }, { coverage: { coverage: "package", lessonsRemaining: 8 } }])(
  "rejects malformed students and hidden payment data %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchQueuePage(query)).rejects.toThrow();
  });

it("rejects payment choices without package access and preserves denial codes", async () => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ value: "package", label: "Package" }] } })
    .mockResolvedValueOnce({ error: { message: "Denied", code: "42501" } });
  await expect(fetchQueueChoices(query, "payment")).rejects.toThrow();
  await expect(fetchQueueChoices(query, "payment")).rejects.toMatchObject({ code: "42501" });
});
