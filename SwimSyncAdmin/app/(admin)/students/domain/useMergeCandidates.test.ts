import { findDuplicatePairs } from "./duplicateStudents";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import type { StudentPage, StudentQuery } from "./studentTableContract";
import { useMergeCandidates } from "./useMergeCandidates";

let fetchStudentPage: Mock;
vi.mock("../dao/studentPage.rpc", () => ({
  get fetchStudentPage() { return fetchStudentPage; },
}));

const query: StudentQuery = {
  search: "Sam", searchField: "student", statusFilter: "Active",
  lowOnly: false, unclaimedOnly: false, missedOnly: false, filters: {},
  sort: { key: "age", dir: "desc" }, offset: 0, limit: 50,
};
const rows: StudentPage["rows"] = Array.from({ length: 1001 }, (_, i) => ({
  id: String(i), full_name: "Sam", date_of_birth: null, gender: null, level_id: null,
  level_label: null, assignment_status: "unassigned", is_active: true, inactivated_at: null,
  parent_id: null, parent_name: "—", classes: [], class_sort_key: null, coach_name: null,
  lessons: 0, postalCodes: [], coverage: null, paymentTag: null, missedInARow: null,
}));
const visible = rows.slice(0, 50);

beforeEach(() => {
  fetchStudentPage = vi.fn();
});

it("reuses the complete active roster without another request", () => {
  const { result } = renderHook(() => useMergeCandidates(true, query, visible, visible.length, true, 0));
  expect(result.current.rows).toEqual(visible);
  expect(fetchStudentPage).not.toHaveBeenCalled();
});

it("loads cross-page candidates for editors with the search but without column or shortcut filters", async () => {
  const filtered = { ...query, filters: { postal: [null] }, unclaimedOnly: true, lowOnly: true };
  fetchStudentPage.mockResolvedValueOnce({ rows: rows.slice(0, 1000), total: 1001 })
    .mockResolvedValueOnce({ rows: rows.slice(1000), total: 1001 });
  const { result } = renderHook(() => useMergeCandidates(true, filtered, visible, 100, true, 0));
  await waitFor(() => expect(result.current.rows).toHaveLength(1001));
  expect(result.current.rows.map(row => row.id)).toEqual(rows.map(row => row.id));
  expect(fetchStudentPage.mock.calls).toEqual([0, 1000].map(offset => [{
    ...query, sort: { key: "full_name", dir: "asc" }, offset, limit: 1000,
  }]));
});

it("disables merge candidates for non-editors", () => {
  const { result } = renderHook(() => useMergeCandidates(false, query, visible, 1001, true, 0));
  expect(result.current.rows).toEqual([]);
  expect(fetchStudentPage).not.toHaveBeenCalled();
});

it("discards partial merge candidates when the second page fails", async () => {
  fetchStudentPage.mockResolvedValueOnce({ rows: rows.slice(0, 1000), total: 1001 })
    .mockRejectedValueOnce(new Error("Access revoked"));
  const { result } = renderHook(() => useMergeCandidates(true, query, visible, 1001, true, 0));
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(fetchStudentPage).toHaveBeenCalledTimes(2);
  expect(result.current.rows).toEqual([]);
});

it.each([
  ["Sam Lim", "b", "a"],
  ["Sam Lee", "a", "b"],
])("keeps the same zero-lesson survivor for Sam Lee and %s regardless of paging", async (name, first, second) => {
  const ordered = [
    { ...rows[0], id: first, full_name: "Sam Lee", parent_id: "p" },
    { ...rows[1], id: second, full_name: name, parent_id: "p" },
  ];
  const reversed = [...ordered].reverse();
  const complete = renderHook(() => useMergeCandidates(true, query, reversed, 2, true, 0));
  expect(fetchStudentPage).not.toHaveBeenCalled();
  fetchStudentPage.mockResolvedValueOnce({ rows: ordered, total: 2 });
  const paged = renderHook(() => useMergeCandidates(true, query, reversed.slice(0, 1), 2, true, 0));
  await waitFor(() => expect(paged.result.current.rows).toHaveLength(2));
  for (const roster of [paged, complete]) {
    const pairs = findDuplicatePairs(roster.result.current.rows.map(row => ({
      ...row, parentId: row.parent_id, isActive: row.is_active,
    })));
    expect(pairs.map(pair => pair.survivor.id)).toEqual([first]);
  }
});
