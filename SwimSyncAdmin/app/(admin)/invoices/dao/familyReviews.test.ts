import { beforeEach, expect, it, vi } from "vitest";
import { familyReviews } from "./invoices.rpc";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const id = (n: number) => "10000000-0000-0000-0000-" + String(n).padStart(12, "0");
const school = id(1);
const row = { student_id: id(2), student_name: "Ava", lesson_session_id: id(3),
  lesson_day: "2026-09-01", parent_id: id(4), parent_name: "Family One" };
const transferred = { ...row, student_id: id(5), student_name: "Former student", parent_id: null, parent_name: null };
const cases = Array.from({ length: 1000 }, (_, i) => ({ ...row, student_id: id(i + 10) }));

function response(rows: object[], count: number | null = rows.length) {
  const page = (from: number, to: number) => ({ data: rows.slice(from, to + 1), count, error: null });
  const range = vi.fn(async (from: number, to: number) => page(from, to));
  const order = vi.fn().mockReturnThis();
  rpc.mockReturnValue(Object.assign(Promise.resolve(page(0, 999)), { order, range }));
  return { order, range };
}

beforeEach(() => vi.resetAllMocks());

it("uses a stable order and verifies every page, retaining the case without a transferred parent", async () => {
  const rows = [transferred, ...cases];
  const { order, range } = response(rows);
  const result = await familyReviews(school);
  expect(rpc).toHaveBeenCalledWith("lesson_family_reviews", { p_school: school }, { count: "exact" });
  const sort = [["lesson_day"], ["student_id"], ["lesson_session_id"]];
  expect(order.mock.calls).toEqual([...sort, ...sort, ...sort, ...sort]);
  expect(range.mock.calls).toEqual([[0, 999], [1000, 1999], [0, 999], [1000, 1999]]);
  expect(result).toEqual(rows);
});

it("rejects truncation after the first full page", async () => {
  response(cases, 1001);
  await expect(familyReviews(school)).rejects.toThrow();
});

it("rejects a missing exact count", async () => {
  response([], null);
  await expect(familyReviews(school)).rejects.toThrow();
});

it("rejects two family candidates for the same student and lesson", async () => {
  response([row, { ...row, parent_id: id(6) }]);
  await expect(familyReviews(school)).rejects.toThrow();
});

it.each([
  { parent_id: null, parent_name: "Private family" }, { parent_id: id(4), parent_name: null },
  { parent_id: undefined }, { parent_name: " " }, { parent_id: "bad" }, { student_id: "bad" },
  { student_name: null }, { lesson_session_id: "" }, { lesson_day: "2026-02-29" }, { lesson_day: "2026-13-05" },
])("rejects incomplete identities and dates without exposing the response %j", async patch => {
  response([{ ...row, ...patch }]);
  await expect(familyReviews(school)).rejects.toThrow("Incomplete family review");
});
