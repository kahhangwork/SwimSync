import { describe, expect, it } from "vitest";
import { permissionsFromRows } from "@/lib/permissions";
import type { RosterRow } from "../types";
import { canGiveMessageTime, canUndo, decisionTag, nowForInput, removesCharge, sgInstant, type Decision } from "./missedLessons";

const decision = (reason: string, deadline: string | null = "2026-12-20T05:00:00Z"): Decision => ({ student_id: "s", reason, deadline, undone_reason: null });
const perms = (levels: Record<string, string>) => permissionsFromRows(Object.entries(levels).map(([area, level]) => ({ area, level })));
const row = (prev: RosterRow["prev"]) => ({ studentId: "s", prev }) as RosterRow;

describe("who may undo a charge", () => {
  it.each([
    ["charged_adhoc", "billing", true], ["charged_adhoc", "packages", false],
    ["charged_package", "packages", true], ["charged_package", "billing", false],
    ["dated_package", "billing", false], ["undone", "packages", false],
  ])("%s with %s edit: %s", (reason, area, allowed) => expect(canUndo(decision(reason), perms({ [area]: "edit" }))).toBe(allowed));
});

it("a message time can be given before marking or on an absent child, by Operations edit only", () => {
  const edit = perms({ operations: "edit" });
  expect([null, "absent", "present", "cancelled_rain"].map((m) => canGiveMessageTime(row(m as RosterRow["prev"]), false, edit, true, undefined))).toEqual([true, true, false, false]);
  expect(canGiveMessageTime(row("absent"), true, edit, true, undefined)).toBe(false);
  expect(canGiveMessageTime(row("absent"), false, perms({ operations: "view", billing: "edit" }), true, undefined)).toBe(false);
});

it("asks for a reason only when the time given removes a charge, and the exact deadline counts", () => {
  expect(["2026-12-20T13:00", "2026-12-20T13:01", ""].map((t) => removesCharge(decision("charged_adhoc"), t))).toEqual([true, false, false]);
  expect(removesCharge(decision("dated_package"), "2026-12-20T12:00")).toBe(false);
});

it("reads and fills the time in Singapore, whatever the computer's clock says", () => {
  expect(nowForInput(new Date("2026-12-19T17:05:00Z"))).toBe("2026-12-20T01:05");
  expect(Date.parse(sgInstant("2026-12-20T01:05"))).toBe(Date.parse("2026-12-19T17:05:00Z"));
});

it("explains every decision the database can make", () => {
  const all = ["setting_off", "notice_in_time", "marked_early", "dated_package", "package_ended", "trial", "no_parent", "settled_outside", "lesson_cancelled"];
  for (const reason of all) expect([decisionTag(decision(reason)).text, decisionTag(decision(reason)).why.length > 10]).toEqual(["Not charged", true]);
  expect(decisionTag({ ...decision("undone"), undone_reason: "Was ill" })).toMatchObject({ text: "Charge removed", why: "Was ill" });
});
