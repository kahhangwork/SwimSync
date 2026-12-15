
import { describe, expect, it } from "vitest";
import { sgDayEnd, sgDayStart } from "../constants";
import { formatWhen, KIND_LABEL } from "./historyRows";

describe("the audit filter's day bounds", () => {
  it("spells the Singapore offset on the start of the day", () => {
    expect(sgDayStart("2026-09-21")).toBe("2026-09-21T00:00:00+08:00");
  });

  it("spells it on the end of the day, inclusive of 23:59:59", () => {
    expect(sgDayEnd("2026-09-21")).toBe("2026-09-21T23:59:59+08:00");
  });

  it("never emits a zoneless bound", () => {
    for (const b of [sgDayStart("2026-01-01"), sgDayEnd("2026-01-01")]) {
      expect(b).toMatch(/\+08:00$/);
    }
  });
});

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
