import { describe, expect, it } from "vitest";
import { ACTION_LABEL, entityLabel, formatWhen, KIND_LABEL, whatLabel } from "./historyRows";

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

describe("ACTION_LABEL", () => {
  it.each([
    ["lesson_change_confirmed", "Lesson change confirmed"],
    ["lesson_waived", "Lesson charge waived"],
    ["lesson_waiver_reversed", "Lesson waiver reversed"],
  ])("names %s without showing review details", (action, label) => {
    expect(ACTION_LABEL.get(action)).toBe(label);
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

describe("the type of thing changed", () => {
  it("is named the way the screens name it, and an unknown type is shown as stored", () => {
    expect(["lesson_session", "ParentTenant", "Tenant", "parent_package", "Student", "new_kind"].map(entityLabel))
      .toEqual(["Lesson", "Family", "Business", "Package", "Student", "new_kind"]);
    expect(["Changed lesson_session", "Created ParentTenant", "— Class"].map(whatLabel)).toEqual(["Changed Lesson", "Created Family", "— Class"]);
  });
});
