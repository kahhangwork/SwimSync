import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerPage } from "@/lib/tableQuery";
import type { AttendanceQuery, AttendanceRecord } from "../types";
import { useAttendance } from "./useAttendance";

const pages = vi.hoisted(() => ({
  fetchAttendancePage: vi.fn<(query: AttendanceQuery) => Promise<ServerPage<AttendanceRecord>>>(),
  fetchAttendanceChoices: vi.fn(),
}));
vi.mock("../dao/attendancePage.rpc", () => pages);
const makeups = vi.hoisted(() => ({ loadMakeupData: vi.fn(), bookMakeup: vi.fn() }));
vi.mock("../dao/attendance.repo", () => ({ ...makeups, loadPackageCoverage: async () => [] }));
vi.mock("@/lib/supabase", () => {
  throw new Error("Attendance tests must not reach Supabase");
});

const marks = Array.from({ length: 1001 }, (_, index): AttendanceRecord => ({
  id: `mark-${index}`, student_id: `student-${index}`, student_name: `Student ${String(1001 - index).padStart(4, "0")}`,
  class_id: "class", class_title: "Swim",
  session_date: "2026-12-10", status: "cancelled_rain",
  ...(index === 1000
    ? { lesson_session_id: "shadow-only", main_coach_id: null, coach_name: null, is_cover: false }
    : { lesson_session_id: "session", main_coach_id: "cover", coach_name: "Cover", is_cover: true }),
  shadow_coach_ids: ["s1", "s2"], shadow_coach_names: ["First", "Second"],
}));

function page({ offset, limit }: AttendanceQuery) {
  return {
    rows: marks.slice(offset, offset + limit), offset, total: marks.length,
    scopeTotal: 1100, revision: "one",
  };
}

beforeEach(() => {
  makeups.loadMakeupData.mockResolvedValue({ classRows: [], enrolRows: [] });
  pages.fetchAttendancePage.mockImplementation(async query => page(query));
});

function captureDownloads() {
  const download = vi.fn<typeof URL.createObjectURL>(() => "blob:attendance");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = download;
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  return download;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  const { result } = renderHook(() => useAttendance());
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe("attendance server results", () => {
  it("shows the requested page in server order, including date ties", async () => {
    const result = await mount();
    expect(result.current.total).toBe(1001);
    await act(async () => result.current.setOffset(result.current.query.limit));
    const { offset, limit } = result.current.query;
    expect(offset).toBe(limit);
    expect(result.current.visible.map(row => row.id)).toEqual(marks.slice(limit, 2 * limit).map(row => row.id));
  });

  it("exports all 1001 marks in order with the same search, dates, filters and sort", async () => {
    const result = await mount();
    const criteria: Partial<AttendanceQuery> = {
      searchField: "coach", search: "First", sort: { key: "student_name", dir: "desc" },
      filters: { from: ["2026-12-01"], to: ["2026-12-31"], status: ["cancelled_rain"] },
    };
    act(() => result.current.change(criteria));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const download = captureDownloads();
    const start = pages.fetchAttendancePage.mock.calls.length;
    await act(async () => result.current.handleExportCsv());
    expect(pages.fetchAttendancePage.mock.calls.slice(start)).toEqual([
      [{ ...criteria, offset: 0, limit: 1000 }],
      [{ ...criteria, offset: 1000, limit: 1000 }],
    ]);
    expect(download).toHaveBeenCalledTimes(1);
    const csv = new TextDecoder().decode(await (download.mock.calls[0][0] as Blob).arrayBuffer());
    expect(csv.split("\r\n")).toEqual([
      "Student,Class,Coach,Date,Status",
      ...marks.slice(0, 1000).map(row => `${row.student_name},Swim,Cover (cover); +First (shadow); +Second (shadow),2026-12-10,Cancelled (Rain)`),
      "Student 0001,Swim,'+First (shadow); +Second (shadow),2026-12-10,Cancelled (Rain)",
    ]);
  });

  it("creates no partial CSV when access is denied after the first thousand", async () => {
    const result = await mount();
    pages.fetchAttendancePage.mockImplementation(async query => {
      if (query.offset === 1000) throw new Error("Access denied");
      return page(query);
    });
    const download = captureDownloads();
    const start = pages.fetchAttendancePage.mock.calls.length;
    await act(async () => result.current.handleExportCsv());
    expect(pages.fetchAttendancePage.mock.calls.slice(start).map(([query]) => query.offset)).toEqual([0, 1000]);
    expect(result.current.exportNotice).toBeTruthy();
    expect(download).not.toHaveBeenCalled();
  });
});

it("labels repeated host titles, refuses identical hosts and books the chosen ID", async () => {
  const host = (id: string, title: string, day_of_week: string) =>
    ({ id, title, day_of_week, start_time: "09:00:00", category_id: "cat", is_active: true });
  makeups.loadMakeupData.mockResolvedValue({
    classRows: [host("class", "Swim", "monday"), host("a", "Host", "sunday"), host("b", "Host", "monday"),
      host("t1", "Twin", "friday"), host("t2", "Twin", "friday")],
    enrolRows: [{ student_id: "student-0", class_id: "class" }],
  });
  makeups.bookMakeup.mockResolvedValue(null);
  const result = await mount();
  act(() => result.current.openMakeup(marks[0]));
  await waitFor(() => expect(result.current.makeupHosts.map(c => [c.id, c.label, c.ambiguous])).toEqual([
    ["b", "Host · Mon 9:00 AM", false], ["a", "Host · Sun 9:00 AM", false],
    ["t1", "Twin · Fri 9:00 AM", true], ["t2", "Twin · Fri 9:00 AM", true],
  ]));
  act(() => { result.current.setMkHost("t2"); result.current.setMkDate("2099-01-02"); });
  await act(async () => result.current.handleBookMakeup());
  expect(makeups.bookMakeup).not.toHaveBeenCalled();
  expect(result.current.mkError).toMatch(/identical/);
  act(() => result.current.setMkHost("a"));
  await act(async () => result.current.handleBookMakeup());
  expect(makeups.bookMakeup).toHaveBeenCalledExactlyOnceWith({
    classId: "a", date: "2099-01-02", studentId: "student-0", homeClassId: "class",
  });
});

it.each([
  ["17:00:00", "Swim · Mon 9:00 AM", true],
  ["09:00:00", "Swim · Mon 9:00 AM", false],
])("names the missed class when another of the child's classes shares its title at %s", async (start_time, label, books) => {
  const row = { title: "Swim", day_of_week: "monday", start_time: "09:00:00", category_id: "cat", is_active: true };
  makeups.loadMakeupData.mockResolvedValue({
    classRows: [{ ...row, id: "class" }, { ...row, id: "twin", start_time }, { ...row, id: "host", title: "Host" }],
    enrolRows: ["class", "twin"].map(class_id => ({ student_id: "student-0", class_id })),
  });
  makeups.bookMakeup.mockClear();
  makeups.bookMakeup.mockResolvedValue(null);
  const result = await mount();
  act(() => result.current.openMakeup(marks[0]));
  await waitFor(() => expect(result.current.makeupHome).toEqual({ id: "class", label, ambiguous: !books }));
  act(() => { result.current.setMkHost("host"); result.current.setMkDate("2099-01-05"); });
  await act(async () => result.current.handleBookMakeup());
  expect(makeups.bookMakeup).toHaveBeenCalledTimes(books ? 1 : 0);
  if (!books) expect(result.current.mkError).toMatch(/identical/);
});

it("gives each class its colour from the classes it already read", async () => {
  makeups.loadMakeupData.mockResolvedValue({
    classRows: [{ id: "class", title: "Swim", day_of_week: "monday", start_time: "09:00:00", category_id: "cat", is_active: true, colour: "rose" }],
    enrolRows: [],
  });
  const result = await mount();
  await waitFor(() => expect(result.current.classColour("class")).toBe("rose"));
  expect(result.current.classColour("gone")).toBeUndefined();
});
