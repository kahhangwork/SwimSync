import { describe, it, expect } from "vitest";
const pinned = process.env.TEST_TZ || "UTC";

describe("tests run in the pinned zone: UTC by default, TEST_TZ for the non-UTC CI legs (§7.315)", () => {
  it("the runtime zone is the pinned one", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(pinned);
  });

  (pinned === "UTC" ? it : it.skip)("the runtime offset is zero by default", () => {
    expect(new Date("2026-09-30T17:30:00Z").getTimezoneOffset()).toBe(0);
    expect(new Date("2026-09-30T17:30:00Z").getDate()).toBe(30);
  });
});
