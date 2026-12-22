import { expect, it, vi } from "vitest";
import { fetchBacklogPage, fetchBacklogChoices } from "./backlogPage.rpc";
import { WHOLE_PACKAGE } from "../domain/backlogDraw";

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
  summary: { total: 3, thisPackage: 1, otherPackage: 1, adhoc: 1, fingerprint: "f".repeat(64) },
};

const windows = [WHOLE_PACKAGE, { after: "2026-09-01", through: "2026-09-29" }];

it.each(windows)("sends the same dates, literal search and filters for data and choices (%o)", async window => {
  rpc.mockClear();
  const options = { ...page, rows: [{ value: id(3), label: "Group" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: options });
  expect(await fetchBacklogPage(id(4), window, query)).toMatchObject(page);
  expect(await fetchBacklogChoices(id(4), window, query, "class_title")).toMatchObject(options);
  expect(rpc.mock.calls).toEqual(["", "class_title"].map(p_column => ["package_backlog_page", {
    p_package: id(4), p_after: window.after, p_through: window.through, p_query: query, p_column,
  }]));
});

it.each([{ rows: [] }, { rows: [{ ...row, id: id(1) }] },
  { summary: { ...page.summary, adhoc: 0 } }, { scopeTotal: 0 },
  { summary: { ...page.summary, fingerprint: undefined } }])("rejects an incomplete preview", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchBacklogPage(id(4), WHOLE_PACKAGE, query)).rejects.toThrow();
});
