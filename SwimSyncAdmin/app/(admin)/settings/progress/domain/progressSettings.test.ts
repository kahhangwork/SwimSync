import { beforeEach, expect, it, vi } from "vitest";
import type { ProgressSchedule } from "../types";

const rpc = vi.hoisted(() => ({ loadProgressSettings: vi.fn(), setProgressSchedule: vi.fn() }));
vi.mock("../dao/progressSettings.rpc", () => rpc);

import { progressExample, progressSettings } from "./progressSettings";

const monthly: ProgressSchedule = { on: true, every: 1, unit: "month", coaches: [{ name: "Lee", children: 12 }, { name: "Wen", children: 3 }] };
const row = (update_every: number | null, update_unit: string | null) => ({ data: [{ update_every, update_unit, coaches: monthly.coaches }], error: null, status: 200 });

beforeEach(() => {
  rpc.loadProgressSettings = vi.fn().mockResolvedValue(row(1, "month"));
  rpc.setProgressSchedule = vi.fn().mockResolvedValue({ error: null, status: 204 });
});

it.each<Partial<ProgressSchedule>>([{ every: 1, unit: "week" }, { every: 52, unit: "week" }, { every: 12 }, { on: false, every: null }, { on: false, every: 99 }])(
  "accepts %j", (patch) => expect(progressSettings.check({ ...monthly, ...patch })).toBeNull());

it.each<[Partial<ProgressSchedule>, string]>([
  [{ every: null }, "Enter how many weeks or months."],
  [{ every: 0 }, "Choose 1 to 52 weeks, or 1 to 12 months."],
  [{ every: 1.5 }, "Choose 1 to 52 weeks, or 1 to 12 months."],
  [{ every: 13 }, "Choose 1 to 52 weeks, or 1 to 12 months."],
  [{ every: 53, unit: "week" }, "Choose 1 to 52 weeks, or 1 to 12 months."],
])("refuses %j, with no example", (patch, message) => {
  expect(progressSettings.check({ ...monthly, ...patch })).toBe(message);
  expect(progressExample({ ...monthly, ...patch })).toBeNull();
});

it.each<[string, Partial<ProgressSchedule>, string]>([
  ["monthly", {}, "Coach Lee has 12 children, so about 3 become due each week."],
  ["every 2 weeks", { every: 2, unit: "week" }, "Coach Lee has 12 children, so about 6 become due each week."],
  ["one a week", { every: 12, unit: "week" }, "Coach Lee has 12 children, so about 1 becomes due each week."],
  ["slow", { every: 6 }, "Coach Lee has 12 children, so about 2 become due each month."],
  ["one child, yearly", { every: 12, coaches: [{ name: "Coach Wen", children: 1 }] }, "Coach Wen has 1 child, so less than one becomes due each month."],
  ["no coach yet", { every: 2, coaches: [] }, "Each child in a class becomes due every 2 months. No coach has children in a class yet."],
  ["off", { on: false }, "The schedule is off, so no child becomes due. Coaches can still write updates."],
])("example: %s", (_name, patch, sentence) => expect(progressExample({ ...monthly, ...patch })).toBe(sentence));

it("a school that never set it reads as off, ready to switch on monthly", async () => {
  rpc.loadProgressSettings.mockResolvedValue(row(null, null));
  expect((await progressSettings.load("t1")).data).toEqual({ ...monthly, on: false });
});

it("no row, which is what a role without access gets, is a failure and not off", async () => {
  rpc.loadProgressSettings.mockResolvedValue({ data: [], error: null, status: 200 });
  expect((await progressSettings.load("t1")).data).toBeNull();
});

it("saves the number and unit together, and off as nothing at all", async () => {
  await progressSettings.save("t1", { on: true, every: 6, unit: "week" }, {});
  await progressSettings.save("t1", { on: false, every: 6, unit: "week" }, {});
  expect(rpc.setProgressSchedule.mock.calls).toEqual([[6, "week"], [null, null]]);
});

it("a refused save is returned, never read back as saved", async () => {
  rpc.setProgressSchedule.mockResolvedValue({ error: { code: "42501", message: "Your role cannot change this setting." }, status: 403 });
  expect(await progressSettings.save("t1", { on: true, every: 6, unit: "week" }, {})).toEqual({
    data: null, error: { code: "42501", message: "Your role cannot change this setting." }, status: 403,
  });
  expect(rpc.loadProgressSettings).not.toHaveBeenCalled();
});
