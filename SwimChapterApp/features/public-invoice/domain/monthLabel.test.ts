import { monthLabel } from "./monthLabel";

describe("monthLabel (characterisation)", () => {
  it("'YYYY-MM' -> month name + year; unparseable input is returned as-is", () => {
    expect(monthLabel("2026-08")).toBe("August 2026");
    expect(monthLabel("garbage")).toBe("garbage");
  });
});
