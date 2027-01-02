import { describe, expect, it } from "vitest";
import type { StudentQuery } from "../domain/studentTableContract";
import { studentTableRequest } from "./studentTableQuery";

const query: StudentQuery = {
  search: "",
  searchField: "student",
  statusFilter: "Active",
  lowOnly: false,
  unclaimedOnly: false,
  missedOnly: false,
  filters: {},
  sort: { key: "full_name", dir: "asc" },
  offset: 0,
  limit: 1,
};

describe("studentTableRequest", () => {
  it("trims only outer search whitespace and preserves literal punctuation and paging", () => {
    const term = '50%_\\x,  (a.b)*"';
    const input: StudentQuery = {
      ...query,
      search: ` \t${term}\n`,
      searchField: "parent",
      statusFilter: "Unassigned",
      lowOnly: true,
      unclaimedOnly: true,
      missedOnly: false,
      sort: { key: "class_sort_key", dir: "desc" },
      offset: 2000,
      limit: 1000,
    };
    const before = structuredClone(input);
    expect(studentTableRequest(input)).toStrictEqual({ ...before, search: term });
    expect(input).toStrictEqual(before);
  });

  it("keeps first occurrences including null and removes empty selections without mutation", () => {
    const input: StudentQuery = {
      ...query,
      filters: {
        parent_name: ["Z", null, "Z", " A ", null, "", "A"],
        gender: [],
        age: undefined,
        coach_name: [null],
      },
    };
    const before = structuredClone(input);
    expect(studentTableRequest(input)).toStrictEqual({
      ...query,
      filters: { parent_name: ["Z", null, " A ", "", "A"], coach_name: [null] },
    });
    expect(input).toStrictEqual(before);
  });

  it("accepts all displayed columns and every supported sort and status", () => {
    const keys = [
      "full_name", "age", "gender", "date_of_birth", "level_label",
      "parent_name", "status", "class_sort_key", "coach_name", "payment_tag",
    ] as const;
    const columns = [...keys, "postal", "package", "left", "expires"];
    const filters = Object.fromEntries(columns.map(key => [key, ["1"]]));
    for (const key of keys) {
      const input: StudentQuery = { ...query, filters, sort: { key, dir: "asc" } };
      expect(studentTableRequest(input)).toStrictEqual(input);
    }
    for (const statusFilter of ["Active", "Inactive", "All", "Assigned", "Unassigned"] as const) {
      const input = { ...query, statusFilter };
      expect(studentTableRequest(input)).toStrictEqual(input);
    }
  });

  const invalid: Record<string, unknown>[] = [
    { tenant_id: "other" },
    { search: 0 },
    { searchField: "email" },
    { statusFilter: "active" },
    { lowOnly: "false" },
    { missedOnly: "true" },
    { unclaimedOnly: 1 },
    { sort: null },
    { sort: { key: "age", dir: "ascending" } },
    { sort: { ...query.sort, extra: true } },
    ...["postal", "package", "left", "expires", "id", "constructor"].map(key => ({
      sort: { key, dir: "desc" },
    })),
    { filters: null },
    { filters: [] },
    { filters: { id: [] } },
    { filters: { constructor: ["x"] } },
    { filters: { age: "7" } },
    { filters: { age: ["7", 8] } },
    { limit: 0 },
    { limit: 1001 },
    { limit: 1.5 },
    { offset: -1 },
    { offset: 1.5 },
    { offset: "0" },
    { offset: 51, limit: 50 },
    { offset: Number.MAX_SAFE_INTEGER },
    { offset: Number.MAX_SAFE_INTEGER + 1 },
  ];

  it.each(invalid)("rejects invalid request patch %j", patch => {
    expect(() => studentTableRequest({ ...query, ...patch } as StudentQuery)).toThrow(RangeError);
  });
});

it.each(["lowOnly", "unclaimedOnly", "missedOnly"] as const)("%s reaches the database as it was ticked", (key) => {
  const all = { ...query, lowOnly: false, unclaimedOnly: false, missedOnly: false };
  expect(studentTableRequest({ ...all, [key]: true })).toMatchObject({ lowOnly: false, unclaimedOnly: false, missedOnly: false, [key]: true });
});
