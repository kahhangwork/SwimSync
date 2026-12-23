import { expect, it } from "vitest";
import { mainAction } from "./invoiceAction";

const inv = (over: object) => ({ status: "outstanding", paid_claimed_at: null, is_overdue: false, wa_number: "a number", ...over });
const claimed = { paid_claimed_at: "2026-12-01T02:00:00Z" };

it.each([
  ["outstanding", {}, "pay"],
  ["overdue", { is_overdue: true }, "remind"],
  ["overdue with no phone number", { is_overdue: true, wa_number: null }, "pay"],
  ["claimed", claimed, "confirm"],
  ["claimed and overdue", { ...claimed, is_overdue: true }, "confirm"],
  ["claimed, overdue and with no phone number", { ...claimed, is_overdue: true, wa_number: null }, "confirm"],
])("%s", (_status, over, action) => expect(mainAction(inv(over))).toBe(action));
