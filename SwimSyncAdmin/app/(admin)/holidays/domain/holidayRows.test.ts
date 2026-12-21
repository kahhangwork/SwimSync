import { describe, expect, it } from "vitest";
import { clampExtDays } from "./holidayRows";

describe("clampExtDays", () => {
  it("clamps to 0..90 and truncates", () => {
    expect(clampExtDays(7)).toBe(7);
    expect(clampExtDays(-3)).toBe(0);
    expect(clampExtDays(120)).toBe(90);
    expect(clampExtDays(5.9)).toBe(5);
  });
});
