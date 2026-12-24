import { expect, it, vi } from "vitest";
import { fetchClassChoices, fetchClassPage, loadShadowRates, updateClassDetails } from "./classes.repo";
import type { ClassQuery, ClassRecord } from "../types";

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc, from } }));

const id = "16800000-0000-0000-0000-000000000001";
const row: ClassRecord = {
  id, title: "Beginners", coach_id: id, coach_name: "—", day_of_week: "monday",
  start_time: "09:00:00", end_time: "10:00:00", location_id: id, location_name: "North",
  price_per_lesson: 35, category_id: null, category_default_capacity: null, capacity: null,
  colour: null, student_count: 2, trial_count: 1, is_active: false, deactivated_at: null,
};
const query: ClassQuery = {
  search: "%_,", searchField: "all", sort: { key: "student_count", dir: "desc" },
  offset: 0, limit: 50, filters: { location_name: [id] },
};
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 9, revision: "a".repeat(64),
  summary: { active: 7, retired: 2 } };

it("keeps retired class status independent of its enrolments and passes the same scope to choices", async () => {
  rpc.mockClear();
  const retired = { ...page, rows: [{ ...row, deactivated_at: "2026-12-20T01:00:00+00:00" }] };
  const choices = { ...page, rows: [{ value: id, label: "North" }] };
  rpc.mockResolvedValueOnce({ data: retired }).mockResolvedValueOnce({ data: choices });
  expect(await fetchClassPage(query, true)).toMatchObject(retired);
  expect(await fetchClassChoices(query, "location_name", true)).toMatchObject(choices);
  expect(rpc.mock.calls).toEqual(["", "location_name"].map(p_column => ["class_table", {
    p_query: query, p_column, p_show_retired: true,
  }]));
});

it("accepts a class whose price the role may not see", async () => {
  const hidden = { ...page, rows: [{ ...row, price_per_lesson: null }] };
  rpc.mockResolvedValueOnce({ data: hidden });
  expect(await fetchClassPage(query, true)).toMatchObject(hidden);
});

it.each([{ price_per_lesson: undefined }, { price_per_lesson: -1 }, { id: "" }, { trial_count: -1 }, { student_count: null }, { is_active: 1 }])(
  "rejects malformed class data %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchClassPage(query, true)).rejects.toThrow();
  });

it("rejects missing totals and malformed choices", async () => {
  rpc.mockResolvedValueOnce({ data: { ...page, summary: null } })
    .mockResolvedValueOnce({ data: { ...page, rows: [{ label: "North" }] } });
  await expect(fetchClassPage(query, true)).rejects.toThrow();
  await expect(fetchClassChoices(query, "location_name", true)).rejects.toThrow();
});

function shadowRates(answer: (start: number, end: number) => unknown) {
  const chain = { select: vi.fn(() => chain), eq: vi.fn(() => chain), order: vi.fn(() => chain),
    range: vi.fn(async (start: number, end: number) => answer(start, end)) };
  from.mockReturnValue(chain);
  return chain;
}

it("reads every shadow rate, past the 1,000 the server sends at once", async () => {
  const rates = Array.from({ length: 1001 }, (_, n) => ({ id: "r" + n, coach_id: "k" + n, effective_from: "2026-02-01" }));
  const chain = shadowRates((start, end) => ({ data: rates.slice(start, end + 1), count: rates.length, error: null }));
  expect(await loadShadowRates()).toEqual({ data: rates, error: null });
  expect(from).toHaveBeenLastCalledWith("coach_rates");
  expect(chain.eq).toHaveBeenCalledWith("role", "shadow");
  expect(chain.order).toHaveBeenCalledWith("id");
});

it.each([{ data: [], count: 1, error: null }, { data: null, count: null, error: { message: "Denied" } }])(
  "never passes off a partial or failed shadow rate read as the whole list %j", async answer => {
    shadowRates(() => answer);
    const result = await loadShadowRates();
    expect(result.data).toBeNull();
    expect(result.error?.message).toBeTruthy();
  });

it.each([
  ["leaves the times alone", null, { title: "New" }, [["id", id]]],
  ["moves a class only over the times it saw",
    { to: { start_time: "09:15", end_time: "10:15" }, seen: { start_time: "09:00:00", end_time: "10:00:00" } },
    { title: "New", start_time: "09:15", end_time: "10:15" },
    [["id", id], ["start_time", "09:00:00"], ["end_time", "10:00:00"]]],
])("an edit %s", async (_, move, sent, matched) => {
  const chain = { update: vi.fn(() => chain), eq: vi.fn(() => chain), select: vi.fn(async () => ({ data: [{ id }], error: null })) };
  from.mockReturnValue(chain);
  await updateClassDetails(id, { title: "New" } as Parameters<typeof updateClassDetails>[1], move);
  expect(chain.update).toHaveBeenCalledWith(sent);
  expect(chain.eq.mock.calls).toEqual(matched);
});
