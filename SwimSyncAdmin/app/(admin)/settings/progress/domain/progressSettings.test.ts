import { beforeEach, expect, it, vi } from "vitest";
import type { ProgressSchedule } from "../types";

const rpc = vi.hoisted(() => ({ loadProgressSettings: vi.fn(), setProgressSchedule: vi.fn() }));
vi.mock("../dao/progressSettings.rpc", () => rpc);

import { progressExample, progressSettings } from "./progressSettings";

const monthly: ProgressSchedule = { schedule: "month:1", whenOn: "month:1", coaches: [{ name: "Lee", children: 12 }, { name: "Wen", children: 3 }] };
const row = (update_every: number | null, update_unit: string | null) => ({ data: [{ update_every, update_unit, coaches: monthly.coaches }], error: null, status: 200 });

beforeEach(() => {
  rpc.loadProgressSettings = vi.fn().mockResolvedValue(row(1, "month"));
  rpc.setProgressSchedule = vi.fn().mockResolvedValue({ error: null, status: 204 });
});

it.each(["week:1", "week:52", "month:12", "off"])("accepts %s", (schedule) => expect(progressSettings.check({ ...monthly, schedule })).toBeNull());

it.each([
  ["month:", "Enter how many weeks or months."],
  ["month:0", "Choose 1 to 52 weeks, or 1 to 12 months."],
  ["month:1.5", "Choose 1 to 52 weeks, or 1 to 12 months."],
  ["month:13", "Choose 1 to 52 weeks, or 1 to 12 months."],
  ["week:53", "Choose 1 to 52 weeks, or 1 to 12 months."],
])("refuses %s, with no example", (schedule, message) => {
  expect(progressSettings.check({ ...monthly, schedule })).toBe(message);
  expect(progressExample({ ...monthly, schedule })).toBeNull();
});

it.each<[string, Partial<ProgressSchedule>, string]>([
  ["monthly", {}, "Coach Lee has 12 children, so about 3 become due each week."],
  ["every 2 weeks", { schedule: "week:2" }, "Coach Lee has 12 children, so about 6 become due each week."],
  ["one a week", { schedule: "week:12" }, "Coach Lee has 12 children, so about 1 becomes due each week."],
  ["slow", { schedule: "month:6" }, "Coach Lee has 12 children, so about 2 become due each month."],
  ["one child, yearly", { schedule: "month:12", coaches: [{ name: "Coach Wen", children: 1 }] }, "Coach Wen has 1 child, so less than one becomes due each month."],
  ["no coach yet", { schedule: "month:2", coaches: [] }, "Each child in a class becomes due every 2 months. No coach has children in a class yet."],
  ["off", { schedule: "off" }, "The schedule is off, so no child becomes due. Coaches can still write updates."],
])("example: %s", (_name, patch, sentence) => expect(progressExample({ ...monthly, ...patch })).toBe(sentence));

it("a school that never set it reads as off, ready to switch on monthly", async () => {
  rpc.loadProgressSettings.mockResolvedValue(row(null, null));
  expect((await progressSettings.load("t1")).data).toEqual({ ...monthly, schedule: "off" });
});

it("no row, which is what a role without access gets, is a failure and not off", async () => {
  rpc.loadProgressSettings.mockResolvedValue({ data: [], error: null, status: 200 });
  expect((await progressSettings.load("t1")).data).toBeNull();
});

it("saves the number and unit together, and off as nothing at all", async () => {
  await progressSettings.save("t1", { schedule: "week:6" }, {});
  await progressSettings.save("t1", { schedule: "off" }, {});
  expect(rpc.setProgressSchedule.mock.calls).toEqual([[6, "week"], [null, null]]);
});

it("a refused save is returned, never read back as saved", async () => {
  rpc.setProgressSchedule.mockResolvedValue({ error: { code: "42501", message: "Your role cannot change this setting." }, status: 403 });
  expect(await progressSettings.save("t1", { schedule: "week:6" }, {})).toEqual({
    data: null, error: { code: "42501", message: "Your role cannot change this setting." }, status: 403,
  });
  expect(rpc.loadProgressSettings).not.toHaveBeenCalled();
});

it("describes a schedule in plain words, for the notice that someone else changed it", () => {
  expect(["off", "week:1", "month:3", "month:"].map((schedule) => progressSettings.describe("schedule", schedule))).toEqual(["Off", "Every 1 week", "Every 3 months", "No number yet"]);
});
