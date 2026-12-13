import { describe, it, expect } from "vitest";
describe("tests run at TZ=UTC, so a mutation proof against an SG-pinned formatter can go red on a +08 Mac (§7.315)", () => {
  it("the runtime offset is zero", () => {
    expect(new Date("2026-09-30T17:30:00Z").getTimezoneOffset()).toBe(0);
    expect(new Date("2026-09-30T17:30:00Z").getDate()).toBe(30);
  });
});
