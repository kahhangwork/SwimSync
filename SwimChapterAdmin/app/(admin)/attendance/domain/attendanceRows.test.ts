import { describe, expect, it } from "vitest";
import { mapMakeupData } from "./attendanceRows";

describe("mapMakeupData", () => {
  it("builds the enrolment set + own-classes map", () => {
    const { enrolmentSet, ownClassesByStudent } = mapMakeupData([], [
      { student_id: "s1", class_id: "c1" },
      { student_id: "s1", class_id: "c2" },
    ]);
    expect(enrolmentSet.has("s1:c1")).toBe(true);
    expect(ownClassesByStudent.get("s1")).toEqual(new Set(["c1", "c2"]));
  });
});
