import { describe, expect, it } from "vitest";
import { capitalize, shadowRateWarning } from "./classRows";

describe("shadowRateWarning — §7.28 sibling: A DATE, NOT A BOOLEAN (RISK 4)", () => {
  it("no rate at all → none", () => {
    expect(shadowRateWarning(null, "2026-09-17")).toBe("none");
  });
  it("rate starts AFTER the assignment → late", () => {
    expect(shadowRateWarning("2026-10-01", "2026-09-17")).toBe("late");
  });
  it("rate starts before the assignment → null (covered)", () => {
    expect(shadowRateWarning("2026-09-01", "2026-09-17")).toBeNull();
  });
  it("rate starts ON the assignment date → null (<= boundary)", () => {
    expect(shadowRateWarning("2026-09-17", "2026-09-17")).toBeNull();
  });
});

describe("capitalize", () => {
  it("capitalizes a weekday", () => {
    expect(capitalize("saturday")).toBe("Saturday");
  });
});
