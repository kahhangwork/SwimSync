import { expect, it, vi } from "vitest";
import { fetchCoachChoices, fetchCoachPage, loadSessionCoaches } from "./coaches.repo";

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc, from } }));

const id = "16800000-0000-0000-0000-000000000001";
const row = { id, profile_id: "16800000-0000-0000-0000-000000000002", full_name: "Twin",
  email: "—", phone: null, class_titles: ["Lane", "Wave"], disabled_at: null };
const query = { search: "%_,", searchField: "all" as const, sort: { key: "classes" as const, dir: "desc" as const },
  offset: 0, limit: 50, filters: { full_name: [id], phone: [null] } };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64) };

it("preserves the literal query and accepts more class choices than coaches", async () => {
  const choices = { ...page, total: 2, rows: [{ value: id, label: "Lane" }, { value: row.profile_id, label: "Wave" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchCoachPage(query)).toMatchObject(page);
  expect(await fetchCoachChoices(query, "classes")).toMatchObject(choices);
  expect(rpc.mock.calls).toEqual(["", "classes"].map(p_column => ["coach_table", { p_query: query, p_column }]));
});

it.each([{ profile_id: null }, { class_titles: [null] }, { disabled_at: false }, { id: "" }])(
  "rejects malformed coach data %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchCoachPage(query)).rejects.toThrow();
  });

it("allows a blank email choice for an invisible profile", async () => {
  const choices = { ...page, rows: [{ value: null, label: "(Blanks)" }] };
  rpc.mockResolvedValueOnce({ data: choices });
  expect(await fetchCoachChoices(query, "email")).toMatchObject(choices);
});

const sessions = Array.from({ length: 1001 }, (_, i) => ({ id: String(i), lesson_sessions: null }));

function mockSessions(fail: boolean) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn(async (start: number, end: number) => fail && start === 1000
      ? { data: null, count: null, error: { message: "offline" } }
      : { data: sessions.slice(start, end + 1), count: sessions.length, error: null }),
  };
  from.mockReturnValue(builder);
  return builder;
}

it("includes override sessions beyond the first thousand for the selected coach", async () => {
  const builder = mockSessions(false);
  const result = await loadSessionCoaches(id);
  expect(result.data).toHaveLength(1001);
  expect(result.data?.[1000]).toEqual(sessions[1000]);
  expect(builder.eq).toHaveBeenCalledWith("coach_id", id);
  expect(builder.order).toHaveBeenCalledWith("id");
  expect(builder.range).toHaveBeenCalledWith(1000, 1999);
});

it("discards incomplete impact data when the second page fails", async () => {
  mockSessions(true);
  const result = await loadSessionCoaches(id);
  expect(result.error?.message).toBe("offline");
  expect(result.data).toBeNull();
});
