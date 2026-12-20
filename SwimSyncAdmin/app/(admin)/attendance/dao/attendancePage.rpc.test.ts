import { describe, expect, it, vi } from "vitest";
import type { AttendanceQuery, AttendanceRecord } from "../types";
import { fetchAttendanceChoices, fetchAttendancePage } from "./attendancePage.rpc";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const row: AttendanceRecord = {
  id: id(1), student_id: id(2), student_name: "Lee", class_id: id(3), class_title: "Monday",
  lesson_session_id: id(4), session_date: "2026-11-02", status: "present",
  main_coach_id: id(5), coach_name: "Sam", is_cover: true,
  shadow_coach_ids: [id(6)], shadow_coach_names: ["Sam"],
};
const page = { rows: [row], offset: 2, total: 3, scopeTotal: 4, revision: "a".repeat(64) };
const filters = { coach_name: [id(6), null], status: ["present"] };
const query: AttendanceQuery = {
  search: "Sam", searchField: "coach", sort: { key: "session_date", dir: "desc" },
  filters: { ...filters, from: ["2026-11-01"], to: ["2026-11-30"] }, offset: 2, limit: 5,
};

describe("attendance_table", () => {
  it("separates date bounds without changing the query or merging namesakes", async () => {
    rpc.mockResolvedValueOnce({ data: page });
    expect(await fetchAttendancePage(query)).toEqual(page);
    expect(rpc).toHaveBeenLastCalledWith("attendance_table", {
      p_query: { ...query, filters }, p_column: "", p_from: "2026-11-01", p_to: "2026-11-30",
    });
    expect(query.filters.from).toEqual(["2026-11-01"]);
  });

  it("omits empty dates and accepts an unassigned coach", async () => {
    const data = { ...page, rows: [{ ...row, coach_name: null, main_coach_id: null, is_cover: false }] };
    rpc.mockResolvedValueOnce({ data });
    expect(await fetchAttendancePage({ ...query, filters: { from: [], to: [""] } })).toEqual(data);
    expect(rpc.mock.lastCall?.[1]).toStrictEqual({ p_query: { ...query, filters: {} }, p_column: "" });
  });

  it("keeps the range for choices and allows more coaches than marks", async () => {
    const data = { ...page, scopeTotal: 1, rows: [{ value: null, label: "(Blanks)" }] };
    rpc.mockResolvedValueOnce({ data });
    expect(await fetchAttendanceChoices(query, "coach_name")).toEqual(data);
    expect(rpc.mock.lastCall?.[1]).toEqual({
      p_column: "coach_name", p_query: { ...query, filters }, p_from: "2026-11-01", p_to: "2026-11-30",
    });
  });

  it.each([
    { id: "" }, { student_id: null }, { student_name: 1 }, { class_title: null }, { class_id: "x" },
    { lesson_session_id: undefined }, { session_date: "2026-02-29" }, { status: "All" },
    { is_cover: 1 }, { main_coach_id: null }, { coach_name: null }, { main_coach_id: "x" },
    { shadow_coach_names: [] }, { shadow_coach_names: [null] }, { shadow_coach_ids: ["x"] },
    { shadow_coach_ids: [id(5)] }, { shadow_coach_ids: [id(6), id(6)], shadow_coach_names: ["A", "A"] },
  ])("rejects malformed attendance %j", async (patch) => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchAttendancePage(query)).rejects.toThrow(/Incomplete/);
  });

  it.each([
    { rows: [] }, { offset: 1 }, { scopeTotal: 2 }, { revision: "invalid" },
    { total: 4, rows: [row, row] },
  ])("rejects invalid pages %j", async (patch) => {
    rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
    await expect(fetchAttendancePage(query)).rejects.toThrow(/Incomplete/);
  });

  it.each([{ value: null }, { value: "Lee" }, { value: id(1), label: null }])(
    "rejects malformed student choices %j", async (patch) => {
      rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ label: "Lee", ...patch }] } });
      await expect(fetchAttendanceChoices(query, "student_name")).rejects.toThrow(/Incomplete/);
    },
  );

  it("surfaces RPC errors", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "denied" } });
    await expect(fetchAttendancePage(query)).rejects.toThrow("denied");
  });
});

it("rejects reversed dates before loading pages or choices", async () => {
  const range: AttendanceQuery = { ...query, filters: { from: ["2026-12-01"], to: ["2026-11-30"] } };
  const before = rpc.mock.calls.length;
  await expect(fetchAttendancePage(range)).rejects.toThrow("Choose an end date on or after the start date.");
  await expect(fetchAttendanceChoices(range, "status")).rejects.toThrow("Choose an end date on or after the start date.");
  expect(rpc.mock.calls.length).toBe(before);
});
