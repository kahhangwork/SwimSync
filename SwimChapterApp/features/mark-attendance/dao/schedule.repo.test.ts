const mockCalls: unknown[][] = [];
jest.mock("@/lib/supabase", () => {
  const chain: unknown = new Proxy({}, {
    get: (_t, name: string) =>
      name === "then"
        ? undefined
        : (...args: unknown[]) => {
            mockCalls.push([name, ...args]);
            return chain;
          },
  });
  return { supabase: chain };
});

import { fetchCoach, fetchHolidays } from "./schedule.repo";

beforeEach(() => {
  mockCalls.length = 0;
});

it("reads holidays of one school, because a coach can also be a parent at another", async () => {
  await fetchHolidays({ tenant_id: "school-1" }, "2026-12-21", "2026-12-27");
  expect(mockCalls).toContainEqual(["from", "tenant_public_holidays"]);
  expect(mockCalls).toContainEqual(["eq", "tenant_id", "school-1"]);
  await fetchCoach({ id: "me" });
  expect(mockCalls).toContainEqual(["select", "id, tenant_id"]);
});
