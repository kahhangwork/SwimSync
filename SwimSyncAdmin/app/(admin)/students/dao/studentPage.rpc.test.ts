import { beforeEach, expect, it, vi, type Mock } from "vitest";
import type { StudentQuery } from "../domain/studentTableContract";
import { fetchStudentChoices, fetchStudentPage } from "./studentPage.rpc";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { get rpc() { return rpc; } } }));

const query: StudentQuery = {
  offset: 50, limit: 50, search: " a%,_ ", searchField: "parent", statusFilter: "Active",
  unclaimedOnly: false, missedOnly: false, lowOnly: true, filters: { postal: ["001234", null] },
  sort: { key: "age", dir: "desc" },
};
const request = { ...query, search: "a%,_" };
const choices = Array.from({ length: 1001 }, (_, i) => ({ value: String(i), label: "Coach " + i }));
const second = { offset: 1000, total: 1001, rows: choices.slice(1000) };

beforeEach(() => {
  rpc = vi.fn();
});

it("passes search punctuation, paging, filters and sort to the page RPC", async () => {
  const data = {
    offset: 50, total: 50, rows: [], unclaimedCount: 2,
    totals: { active: 50, inactive: 3, all: 53 },
  };
  rpc.mockResolvedValueOnce({ data, error: null });
  await expect(fetchStudentPage(query)).resolves.toEqual(data);
  expect(rpc.mock.calls).toEqual([["student_table_page", { p_query: request }]]);
});

it("rejects a short page and surfaces a page RPC error", async () => {
  rpc.mockResolvedValueOnce({ data: { offset: 50, total: 51, rows: [] }, error: null })
    .mockResolvedValueOnce({ data: null, error: { message: "Access revoked" } });
  await expect(fetchStudentPage(query)).rejects.toThrow(/incomplete/i);
  await expect(fetchStudentPage(query)).rejects.toThrow("Access revoked");
});

it("keeps the refusal code on a page error", async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: "Access denied", code: "42501" } });
  await expect(fetchStudentPage(query)).rejects.toMatchObject({ message: "Access denied", cause: "42501" });
});

function firstBatch() {
  rpc.mockResolvedValueOnce({ data: { offset: 0, total: 1001, rows: choices.slice(0, 1000) }, error: null });
}

it("loads all choice IDs in response order independently of the student page", async () => {
  firstBatch();
  rpc.mockResolvedValueOnce({ data: second, error: null });
  await expect(fetchStudentChoices(query, "coach_name")).resolves.toEqual(choices);
  expect(rpc.mock.calls).toEqual([0, 1000].map(offset => [
    "student_table_choices", { p_column: "coach_name", p_query: { ...request, offset, limit: 1000 } },
  ]));
});

it.each([
  ["changed count", { data: { ...second, total: 1002, rows: choices.slice(-2) }, error: null }, /changed/i],
  ["duplicate ID", { data: { ...second, rows: [choices[0]] }, error: null }, /duplicate/i],
  ["missing row", { data: { ...second, rows: [] }, error: null }, /incomplete/i],
  ["wrong offset", { data: { ...second, offset: 0, rows: choices.slice(0, 1000) }, error: null }, /incomplete/i],
  ["RPC failure", { data: null, error: { message: "Access revoked" } }, /Access revoked/],
] as const)("rejects partial choices on second batch %s", async (_, response, message) => {
  firstBatch();
  rpc.mockResolvedValueOnce(response);
  await expect(fetchStudentChoices(query, "coach_name")).rejects.toThrow(message);
  expect(rpc).toHaveBeenCalledTimes(2);
});
