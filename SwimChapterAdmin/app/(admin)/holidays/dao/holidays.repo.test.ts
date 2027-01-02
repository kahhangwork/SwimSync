import { beforeEach, expect, it, type Mock, vi } from "vitest";
import type { HolidayColumn, HolidayQuery } from "../types";
import { fetchHolidayChoices, fetchHolidayPage, fetchHolidayRecovery } from "./holidays.repo";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

beforeEach(() => {
  rpc = vi.fn();
});

const id = "16930000-0000-0000-0000-000000000001";
const row = { id, name: "Closure", holiday_date: "2028-02-29", void_count: 2 };
const query: HolidayQuery = {
  search: "%_,", searchField: "all", filters: { name: [id] },
  sort: { key: "void_count", dir: "desc" }, offset: 0, limit: 50,
};
const page = { offset: 0, total: 1, scopeTotal: 52, rows: [row], revision: "a".repeat(64) };

it("reads all recovery cases including placeholders, refusing partial or duplicate results", async () => {
  const mark = { child: "Former student", title: "Saturday", class_id: id, student_id: id,
    lesson_session_id: id, previous_status: null };
  const range = vi.fn().mockResolvedValueOnce({ data: [mark], count: 1 })
    .mockResolvedValueOnce({ data: [mark], count: 2 })
    .mockResolvedValueOnce({ data: [mark, mark], count: 2 })
    .mockResolvedValueOnce({ data: [{ ...mark, previous_status: "unknown" }], count: 1 });
  rpc.mockReturnValue({ range });
  const read = () => fetchHolidayRecovery("school", row.holiday_date);
  expect(await read()).toEqual([mark]);
  expect(rpc).toHaveBeenCalledWith("holiday_recovery_cases",
    { p_school: "school", p_day: row.holiday_date }, { count: "exact" });
  expect(range).toHaveBeenCalledWith(0, 999);
  await expect(read()).rejects.toThrow();
  await expect(read()).rejects.toThrow();
  await expect(read()).rejects.toThrow();
});

it("sends literal criteria and preserves the scope and attendance count", async () => {
  rpc.mockResolvedValueOnce({ data: page });
  expect(await fetchHolidayPage(query)).toEqual(page);
  expect(rpc.mock.calls).toEqual([["holiday_table", { p_query: query, p_column: "" }]]);
});

it("searches the stored date for a day typed as the table shows it, in the list and in the filter choices", async () => {
  const typed = { ...query, search: "Fri 25 Dec 2026" };
  rpc.mockResolvedValue({ data: { ...page, total: 0, rows: [] } });
  await fetchHolidayPage(typed);
  await fetchHolidayChoices(typed, "name");
  expect(rpc.mock.calls.map(([, args]) => args.p_query)).toEqual([
    { ...typed, search: "2026-12-25" }, { ...typed, search: "2026-12-25" },
  ]);
});

it("preserves separate namesake and date choices", async () => {
  for (const column of ["name", "holiday_date"] as const) {
    const value = column === "name" ? id : row.holiday_date;
    const label = column === "name" ? "Closure · 2028-02-29" : value;
    const data = { ...page, rows: [{ value, label }] };
    rpc.mockResolvedValueOnce({ data });
    expect(await fetchHolidayChoices(query, column)).toEqual(data);
    expect(rpc).toHaveBeenLastCalledWith("holiday_table", { p_query: query, p_column: column });
  }
});

it("describes attendance counts rather than counting distinct sessions", async () => {
  const rows = ["0", "1", "2"].map(value => ({ value, label: "Legacy" }));
  rpc.mockResolvedValueOnce({ data: { ...page, rows, total: 3 } });
  expect((await fetchHolidayChoices(query, "void_count")).rows).toEqual([
    { value: "0", label: "Not voided" },
    { value: "1", label: "Voided · 1 attendance record" },
    { value: "2", label: "Voided · 2 attendance records" },
  ]);
});

it.each([{ id: "bad" }, { name: null }, { holiday_date: "2026-02-29" }, { holiday_date: "2026-13-01" },
  { void_count: -1 }, { void_count: 1.5 }, { void_count: null }])("rejects malformed rows %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
  await expect(fetchHolidayPage(query)).rejects.toThrow();
});

it.each([{ total: 2 }, { offset: 1 }, { scopeTotal: 0 }, { revision: "bad" },
  { rows: [row, { ...row, holiday_date: "2028-02-28" }], total: 2 },
  { rows: [row, { ...row, id: "16930000-0000-0000-0000-000000000002" }], total: 2 },
])("rejects incomplete or duplicate pages %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchHolidayPage(query)).rejects.toThrow();
});

it.each<[HolidayColumn, unknown]>([
  ["name", "Closure"], ["holiday_date", "2026-04-31"], ["void_count", null],
  ["void_count", "-1"], ["void_count", "01"], ["void_count", "1.5"], ["void_count", 1],
])("rejects invalid %s choices %j", async (column, value) => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ value, label: "Choice" }] } });
  await expect(fetchHolidayChoices(query, column)).rejects.toThrow();
});

it("rejects duplicate choice tokens", async () => {
  const choice = { value: id, label: "Closure" };
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [choice, choice], total: 2 } });
  await expect(fetchHolidayChoices(query, "name")).rejects.toThrow();
});

it("surfaces a denial even without a message", async () => {
  rpc.mockResolvedValueOnce({ data: page, error: { code: "42501", message: " " } });
  await expect(fetchHolidayPage(query)).rejects.toMatchObject({ code: "42501", message: "Could not load holidays." });
});

it("uses the reviewed attendance column labels for the filter", async () => {
  const rows = ["0", "1", "2"].map(value => ({ value, label: "Legacy" }));
  rpc.mockResolvedValueOnce({ data: { ...page, rows, total: 3 } });
  expect((await fetchHolidayChoices(query, "void_count", true)).rows.map(row => row.label))
    .toEqual(["No holiday marks", "1 holiday mark", "2 holiday marks"]);
});
