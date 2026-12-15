const mockCalls: { table: string; method: string; args: unknown[] }[] = [];
jest.mock("@/lib/supabase", () => {
  const chain = (table: string): unknown =>
    new Proxy(
      {},
      {
        get: (_t, method) => {
          if (method === "then") return undefined;
          return (...args: unknown[]) => {
            mockCalls.push({ table, method: String(method), args });
            return chain(table);
          };
        },
      }
    );
  return {
    supabase: {
      from: (table: string) => {
        mockCalls.push({ table, method: "from", args: [table] });
        return chain(table);
      },
    },
  };
});

import { loadMakeupBookings, loadTrialBookings } from "./roster.repo";

beforeEach(() => {
  mockCalls.length = 0;
});

describe("roster.repo bookings are bounded below and never above", () => {
  it.each([
    ["trial_bookings", loadTrialBookings],
    ["makeup_bookings", loadMakeupBookings],
  ] as const)("%s reads from winStart with no upper bound", (table, load) => {
    load("class-1", "2026-09-01");
    const onTable = mockCalls.filter((c) => c.table === table);
    expect(onTable.length).toBeGreaterThan(0);
    expect(onTable.filter((c) => c.method === "gte").map((c) => c.args)).toEqual([["session_date", "2026-09-01"]]);
    expect(onTable.filter((c) => ["lte", "lt", "range", "limit"].includes(c.method))).toEqual([]);
    expect(onTable.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["class_id", "class-1"]]);
  });
});
