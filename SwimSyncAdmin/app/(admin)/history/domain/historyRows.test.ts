import { describe, expect, it } from "vitest";
import { formatWhen, KIND_LABEL } from "./historyRows";

describe("formatWhen", () => {
  it("renders an instant in Singapore time regardless of the browser zone", () => {
    const s = formatWhen("2026-09-21T00:30:00Z");
    expect(s).toMatch(/^21 Sep\w* 2026, 8:30 am$/);
  });

  it("puts a UTC evening on the NEXT Singapore day", () => {
    const s = formatWhen("2026-09-21T17:00:00Z");
    expect(s).toMatch(/^22 Sep\w* 2026, 1:00 am$/);
  });
});

describe("KIND_LABEL", () => {
  it("labels every diff kind, including the unknown one", () => {
    expect(KIND_LABEL).toEqual({
      created: "Created",
      updated: "Changed",
      deleted: "Removed",
      unknown: "—",
    });
  });
});
