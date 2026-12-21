import { expect, it, vi } from "vitest";
import { fetchBacklogPage, fetchBacklogChoices } from "./backlogPage.rpc";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const id = (n: number) => "a0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const query = {
  offset: 0, limit: 50, search: "_,%", searchField: "all" as const, filters: { student_name: [id(2)] },
  sort: { key: "session_date" as const, dir: "asc" as const },
};
const row = {
  id: id(1) + ":" + id(2), lesson_session_id: id(1), student_id: id(2), class_id: id(3),
  student_name: "ABC", class_title: "Group", session_date: "2026-09-15", start_time: "07:00:00",
  funding_package_id: id(4), funding_package_name: "Pack", funds_this: true,
};
const page = {
  offset: 0, revision: "a".repeat(64), rows: [row], total: 1, scopeTotal: 3,
  summary: { total: 3, thisPackage: 1, otherPackage: 1, adhoc: 1 },
};

it("sends the same package, literal search and filters for data and choices", async () => {
  rpc.mockClear();
  const options = { ...page, rows: [{ value: id(3), label: "Group" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: options });
  expect(await fetchBacklogPage(id(4), query)).toMatchObject(page);
  expect(await fetchBacklogChoices(id(4), query, "class_title")).toMatchObject(options);
  expect(rpc.mock.calls).toEqual(["", "class_title"].map(p_column => ["package_backlog_table", {
    p_package: id(4), p_query: query, p_column,
  }]));
});

it.each([{ rows: [] }, { rows: [{ ...row, id: id(1) }] },
  { summary: { ...page.summary, adhoc: 0 } }, { scopeTotal: 0 }])("rejects an incomplete preview", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchBacklogPage(id(4), query)).rejects.toThrow();
});
