import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "is"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => { calls.push(["single"]); return { data: "row", error: null }; };
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { referralExample, referralSettings } from "./referralSettings";
import type { ReferralSettings } from "../types";

const on: ReferralSettings = {
  referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10, referral_reward_expiry_days: 90,
  referral_invoice_enabled: false, referral_invoice_discount_type: null, referral_invoice_discount_value: null,
};
const packages = "referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days";
const invoices = "referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value";
const columns = `${packages}, ${invoices}`;
const monthly = { referral_invoice_enabled: true, referral_invoice_discount_type: "amount", referral_invoice_discount_value: 15 } as const;

beforeEach(() => { calls.length = 0; });

it.each<[Partial<ReferralSettings>]>([
  [{}],
  [{ referral_discount_type: null, referral_discount_value: null, referral_reward_expiry_days: null }],
  [{ referral_discount_value: 0 }],
  [monthly],
  [{ ...monthly, referral_invoice_enabled: false }],
  [{ ...monthly, referral_invoice_discount_type: "percent", referral_invoice_discount_value: 100 }],
  [{ referral_discount_value: 100, referral_reward_expiry_days: 1 }],
  [{ referral_discount_type: "amount", referral_discount_value: 100.01 }],
  [{ referral_discount_type: "amount", referral_discount_value: 99_999_999.99, referral_reward_expiry_days: 36_500 }],
])("accepts %j", (patch) => expect(referralSettings.check({ ...on, ...patch })).toBeNull());

it.each<[Partial<ReferralSettings>, RegExp]>([
  [{ referral_discount_type: "free" as never }, /percent off or dollars off/],
  [{ referral_discount_value: null }, /Enter a discount/],
  [{ referral_discount_value: -1 }, /0 or more/],
  [{ referral_discount_value: NaN }, /0 or more/],
  [{ referral_discount_type: null, referral_discount_value: NaN }, /0 or more/],
  [{ referral_discount_value: 100.01 }, /more than 100/],
  [{ referral_discount_value: 10.004 }, /no more than 2 decimals/],
  [{ referral_discount_type: "amount", referral_discount_value: 100_000_000 }, /too large/],
  [{ referral_reward_expiry_days: 0 }, /whole number of days/],
  [{ referral_reward_expiry_days: -5 }, /whole number of days/],
  [{ referral_reward_expiry_days: 1.5 }, /whole number of days/],
  [{ referral_reward_expiry_days: NaN }, /whole number of days/],
  [{ referral_reward_expiry_days: 36_501 }, /too long/],
  [{ referral_invoice_enabled: true }, /Choose a discount for monthly invoices/],
  [{ ...monthly, referral_invoice_discount_type: null }, /percent off or dollars off for monthly invoices/],
  [{ ...monthly, referral_invoice_discount_value: null }, /above 0/],
  [{ ...monthly, referral_invoice_discount_value: 0 }, /above 0/],
  [{ ...monthly, referral_invoice_discount_value: NaN }, /above 0/],
  [{ ...monthly, referral_invoice_enabled: false, referral_invoice_discount_value: null }, /above 0/],
  [{ ...monthly, referral_invoice_discount_type: "percent", referral_invoice_discount_value: 100.01 }, /more than 100/],
  [{ ...monthly, referral_invoice_discount_value: 10.004 }, /no more than 2 decimals/],
  [{ ...monthly, referral_invoice_discount_value: 100_000_000 }, /too large/],
])("refuses %j", (patch, message) => {
  expect(referralSettings.check({ ...on, ...patch })).toMatch(message);
  expect(referralExample({ ...on, ...patch })).toBeNull();
});

it.each<[string, Partial<ReferralSettings>, string | null]>([
  ["percent", {}, "A friend's first S$400.00 package costs S$360.00. The family who referred them has 90 days to use their reward."],
  ["one day", { referral_reward_expiry_days: 1 }, "A friend's first S$400.00 package costs S$360.00. The family who referred them has 1 day to use their reward."],
  ["dollars, no limit", { referral_discount_type: "amount", referral_discount_value: 25.5, referral_reward_expiry_days: null },
    "A friend's first S$400.00 package costs S$374.50. The family who referred them has no time limit on their reward."],
  ["more than the price", { referral_discount_type: "amount", referral_discount_value: 500 },
    "A friend's first S$400.00 package costs S$0.00. The family who referred them has 90 days to use their reward."],
  ["off", { referral_enabled: false, referral_discount_type: null, referral_discount_value: null }, "Referrals are off, so nobody gets a referral discount. Families can still see their code."],
  ["both", monthly, "A friend's first S$400.00 package costs S$360.00. A friend's first S$160.00 monthly invoice costs S$145.00. Each friend gets one discount, on whichever comes first. The family who referred them has 90 days to use their reward."],
  ["monthly invoices only", { ...monthly, referral_discount_type: null, referral_discount_value: null }, "A friend's first S$160.00 monthly invoice costs S$145.00. The family who referred them has 90 days to use their reward."],
  ["on with no discount set", { referral_discount_type: null, referral_discount_value: null }, null],
])("example: %s", (_name, patch, sentence) => expect(referralExample({ ...on, ...patch })).toBe(sentence));

it("describes each value in plain words", () => {
  const { describe } = referralSettings;
  expect([describe("referral_enabled", true), describe("referral_enabled", false)]).toEqual(["On", "Off"]);
  expect([describe("referral_discount_type", "percent"), describe("referral_discount_type", "amount"), describe("referral_discount_type", null)])
    .toEqual(["Percent off", "Dollars off", "None"]);
  expect([describe("referral_discount_value", 12.5), describe("referral_discount_value", null)]).toEqual(["12.5", "None"]);
  expect([describe("referral_reward_expiry_days", 90), describe("referral_reward_expiry_days", null)]).toEqual(["90 days", "No limit"]);
});

it("saves monthly invoices apart from packages, and only with Edit on both areas", () => {
  expect(referralSettings.groups).toEqual([packages.split(", "), invoices.split(", ")]);
  expect(referralSettings.groups.map((keys) => [...new Set(keys.map((k) => String(referralSettings.areaOf!(k))))])).toEqual([["packages"], ["packages,billing"]]);
  expect([referralSettings.id, referralSettings.area]).toEqual(["referrals", "packages"]);
});

it("loads every column", async () => {
  await referralSettings.load("t1");
  expect(calls).toEqual([["from", "tenants"], ["select", columns], ["eq", "id", "t1"], ["single"]]);
});

it("saves exactly the patch it is given, only over the values it saw, and reads every column back", async () => {
  const patch = { referral_discount_type: "amount", referral_discount_value: 5 } as const;
  const seen = { referral_discount_type: null, referral_discount_value: 10 };
  expect(await referralSettings.save("t1", patch, seen)).toEqual({ data: "row", error: null });
  expect(calls).toEqual([["from", "tenants"], ["update", patch], ["eq", "id", "t1"],
    ["is", "referral_discount_type", null], ["eq", "referral_discount_value", 10], ["select", columns], ["single"]]);
});
