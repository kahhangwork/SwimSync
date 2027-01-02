import { describe, expect, it } from "vitest";
import { cleanCode, fewestToKeep, freeName, NOT_CHECKED, pageAfter, QR_GONE, TRY_LATER, twoStepHref, twoStepMessage, WRONG_CODE } from "./twoStep";

describe("pageAfter", () => {
  it("returns to the page the admin asked for", () => {
    const href = twoStepHref("/students?status=active");
    expect(pageAfter(href.slice(href.indexOf("?")))).toBe("/students?status=active");
  });

  it.each(["", "https://evil.test", "//evil.test", "/\\evil.test", "/.//evil.test", "javascript:alert(1)", "/two-step", "/two-step?next=/x"])(
    "sends %j to the dashboard",
    (next) => expect(pageAfter(`?next=${encodeURIComponent(next)}`)).toBe("/dashboard")
  );
});

it("keeps only six digits of what was typed or pasted", () => {
  expect(cleanCode("123 456")).toBe("123456");
  expect(cleanCode("12a34567")).toBe("123456");
});

it("never reuses a name, because the sign-in server refuses a repeat", () => {
  expect(freeName("Backup", ["Main"])).toBe("Backup");
  expect(freeName("Backup", ["Backup", "Backup 2"])).toBe("Backup 3");
});

it("owners keep two, other admins keep one", () => {
  expect([fewestToKeep(true), fewestToKeep(false)]).toEqual([2, 1]);
});

it("tells a wrong code from too many tries and from a failed check", () => {
  expect(twoStepMessage({ code: "mfa_verification_failed", status: 422 })).toBe(WRONG_CODE);
  expect(twoStepMessage({ code: "over_request_rate_limit", status: 429 })).toBe(TRY_LATER);
  expect(twoStepMessage({ code: "mfa_factor_not_found", status: 404 })).toBe(QR_GONE);
  expect(twoStepMessage({ status: 0 })).toBe(NOT_CHECKED);
});
