import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => { calls.push(["single"]); return { data: "row", error: null }; };
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { coachPayExample, coachPaySettings } from "./coachPaySettings";

const columns = "rain_pays_coach, wage_run_day";
const values = { rain_pays_coach: false, wage_run_day: 15 };

beforeEach(() => { calls.length = 0; });

it.each([1, 15, 28])("accepts pay day %s", (wage_run_day) =>
  expect(coachPaySettings.check({ ...values, wage_run_day })).toBeNull());

it.each([null, NaN, 0, -1, 29, 1.5])("refuses pay day %s and shows no example", (wage_run_day) => {
  expect(coachPaySettings.check({ ...values, wage_run_day })).toBe("Enter the pay day as a whole number from 1 to 28.");
  expect(coachPayExample({ ...values, wage_run_day }, "2026-12-22")).toBeNull();
});

it.each([
  ["2026-12-22", false, 15, "November pay is due on 15 Dec. A lesson cancelled by rain pays the coach nothing."],
  ["2026-12-31", true, 1, "November pay is due on 1 Dec. A lesson cancelled by rain pays the coach as normal."],
  ["2027-01-01", true, 5, "December pay is due on 5 Jan. A lesson cancelled by rain pays the coach as normal."],
  ["2026-09-30", false, 28, "August pay is due on 28 Sept. A lesson cancelled by rain pays the coach nothing."],
  ["2027-03-31", false, 10, "February pay is due on 10 Mar. A lesson cancelled by rain pays the coach nothing."],
])("example on %s", (today, rain_pays_coach, wage_run_day, sentence) =>
  expect(coachPayExample({ rain_pays_coach, wage_run_day }, today)).toBe(sentence));

it("describes each value in plain words", () => {
  const { describe } = coachPaySettings;
  expect([describe("rain_pays_coach", true), describe("rain_pays_coach", false)]).toEqual(["On", "Off"]);
  expect([describe("wage_run_day", 15), describe("wage_run_day", null)]).toEqual(["Day 15 of the month", "None"]);
});

it("saves the pay day only, because rain pay needs a start date", () => {
  expect(coachPaySettings.groups).toEqual([["wage_run_day"]]);
  expect([coachPaySettings.id, coachPaySettings.area]).toEqual(["coach-pay", "wages"]);
});

it("loads the business's two columns", async () => {
  await coachPaySettings.load("t1");
  expect(calls).toEqual([["from", "tenants"], ["select", columns], ["eq", "id", "t1"], ["single"]]);
});

it("saves exactly the patch it is given, only over the value it saw, and reads both columns back", async () => {
  expect(await coachPaySettings.save("t1", { wage_run_day: 20 }, { wage_run_day: 15 })).toEqual({ data: "row", error: null });
  expect(calls).toEqual([["from", "tenants"], ["update", { wage_run_day: 20 }], ["eq", "id", "t1"], ["eq", "wage_run_day", 15], ["select", columns], ["single"]]);
});
