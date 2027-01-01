import { expect, it } from "vitest";
import { afterRemoving, testPayload, usedOnBills, whileWaiting } from "./payNow";
import type { PayNowNumbers } from "../types";

const UEN = "T08LL1234A";
const MOBILE = "81234567";
const having = (uen: string | null, mobile: string | null, picture = false): PayNowNumbers => ({
  school: "Look Swim", picture, inUse: { uen, mobile }, waiting: { uen: null, mobile: null },
});

it("the test QR names one number, one cent and the reference TEST", () => {
  expect(testPayload("mobile", MOBILE, "Look Swim")).toContain("0009SG.PAYNOW010100211+6581234567");
  expect(testPayload("uen", UEN, "Look Swim")).toContain("0009SG.PAYNOW010120210T08LL1234A");
  for (const made of [testPayload("mobile", MOBILE, "Look Swim"), testPayload("uen", UEN, "Look Swim")]) {
    expect(made).toContain("54040.01");
    expect(made).toContain("62080104TEST");
  }
});

it.each([
  [having(UEN, MOBILE), "uen"], [having(null, MOBILE), "mobile"], [having(UEN, null), "uen"], [having(null, null), null],
])("bills use the UEN first, and only a confirmed number", (numbers, kind) => {
  expect(usedOnBills({ ...numbers, waiting: { uen: "52912345A", mobile: "65812345" } })).toBe(kind);
});

it.each([
  ["uen", having(null, MOBILE), "Bills use 81234567 until you confirm."],
  ["mobile", having(null, MOBILE), "Bills use 81234567 until you confirm."],
  ["mobile", having(UEN, null), "Bills use the UEN, so this mobile number is only a spare."],
  ["uen", having(null, null), "Bills show no PayNow until you confirm."],
  ["uen", having(null, null, true), "Until you confirm, the parent app shows the old QR picture and payment links show no PayNow."],
] as const)("while a %s waits, says what bills show", (kind, numbers, text) => {
  expect(whileWaiting(kind, numbers)).toBe(text);
});

it.each([
  ["uen", having(UEN, MOBILE), "Unpaid bills will use your mobile number, 81234567, straight away."],
  ["mobile", having(UEN, MOBILE), "Bills keep using your UEN."],
  ["mobile", having(null, MOBILE), "Unpaid bills will show no PayNow until you add and check another number."],
  ["mobile", having(null, MOBILE, true), "The parent app will show the old QR picture, and payment links will show no PayNow, until you add and check another number. Check that the picture is still right."],
] as const)("before removing a %s, says what bills will show", (kind, numbers, text) => {
  expect(afterRemoving(kind, numbers)).toBe(text);
});
