import { describe, expect, it } from "vitest";
import {
  coverageByStudent,
  familyLabel,
  hasNoEndDate, familyLessonsByParent,
} from "./packageCoverage";

const row = (over: Record<string, unknown> = {}) => ({
  student_id: "s1",
  parent_id: "p1",
  tenant_id: "t1",
  coverage: "package",
  lessons_remaining: 8,
  low: true,
  package_id: "pkg1",
  package_name: "8 Group",
  expires_on: "2026-12-01",
  ...over,
});

describe("coverageByStudent", () => {
  it("indexes rows by student_id, carrying the low + covering-package fields", () => {
    const map = coverageByStudent([
      row(),
      row({
        student_id: "s2",
        coverage: "ad_hoc",
        lessons_remaining: null,
        low: false,
        package_id: null,
        package_name: null,
        expires_on: null,
      }),
    ]);
    expect(map.get("s1")).toEqual({
      parentId: "p1",
      tenantId: "t1",
      coverage: "package",
      lessonsRemaining: 8,
      low: true,
      packageId: "pkg1",
      packageName: "8 Group",
      expiresOn: "2026-12-01",
    });
    expect(map.get("s2")?.coverage).toBe("ad_hoc");
    expect(map.get("s2")?.low).toBe(false);
    expect(map.get("s2")?.lessonsRemaining).toBeNull();
  });

  it("low defaults to false when the field is absent or not boolean-true", () => {
    const map = coverageByStudent([row({ low: undefined }), row({ student_id: "s3", low: "yes" })]);
    expect(map.get("s1")?.low).toBe(false);
    expect(map.get("s3")?.low).toBe(false);
  });

  it("returns an empty map for null / undefined / non-array input", () => {
    expect(coverageByStudent(null).size).toBe(0);
    expect(coverageByStudent(undefined).size).toBe(0);
    expect(coverageByStudent("boom").size).toBe(0);
    expect(coverageByStudent({ rows: [] }).size).toBe(0);
  });

  it("skips malformed rows rather than throwing", () => {
    const map = coverageByStudent([
      null,
      42,
      row({ coverage: "yes" }),
      row({ student_id: 7 }),
      row({ student_id: "no-date", package_id: "pkg", expires_on: undefined }),
      row({ student_id: "ok" }),
    ]);
    expect([...map.keys()]).toEqual(["ok"]);
  });

  it("a package without an end date is one that pays and has no date", () => {
    expect(hasNoEndDate({ packageId: "pkg", expiresOn: null })).toBe(true);
    expect(hasNoEndDate({ packageId: null, expiresOn: null })).toBe(false);
    expect(hasNoEndDate({ packageId: "pkg", expiresOn: "2026-12-01" })).toBe(false);
  });

  it("treats a non-numeric lessons_remaining as null", () => {
    const map = coverageByStudent([row({ lessons_remaining: "8" })]);
    expect(map.get("s1")?.lessonsRemaining).toBeNull();
  });
});


describe("familyLessonsByParent (family-grain surfaces)", () => {
  const live = (over: Record<string, unknown> = {}) => ({
    parent_id: "p1",
    expires_on: "2099-01-01",
    live_lessons_remaining: 5,
    ...over,
  });

  it("sums a parent's packages", () => {
    const map = familyLessonsByParent([live(), live({ live_lessons_remaining: 3 })], "2026-08-01");
    expect(map.get("p1")).toBe(8);
  });

  it("excludes a date-expired package", () => {
    const map = familyLessonsByParent(
      [live({ expires_on: "2026-07-31" })],
      "2026-08-01"
    );
    expect(map.has("p1")).toBe(false);
  });

  it("a package with no end date counts, beside a dated one", () => {
    const map = familyLessonsByParent([live({ expires_on: null, live_lessons_remaining: 4 }), live()], "2026-08-01");
    expect(map.get("p1")).toBe(9);
  });

  it("a package expiring TODAY still counts", () => {
    const map = familyLessonsByParent(
      [live({ expires_on: "2026-08-01" })],
      "2026-08-01"
    );
    expect(map.get("p1")).toBe(5);
  });

  it("tolerates garbage input", () => {
    expect(familyLessonsByParent(null, "2026-08-01").size).toBe(0);
    expect(familyLessonsByParent([null, 1, {}], "2026-08-01").size).toBe(0);
  });
});

describe("familyLabel", () => {
  it("labels a package-holding family with the summed count", () => {
    const byParent = new Map([["p1", 8]]);
    expect(familyLabel(byParent, "p1")).toEqual({
      coverage: "package",
      lessonsRemaining: 8,
    });
  });

  it("labels everyone else ad_hoc — explicit both ways", () => {
    expect(familyLabel(new Map(), "p1")).toEqual({
      coverage: "ad_hoc",
      lessonsRemaining: null,
    });
    expect(familyLabel(new Map([["p1", 8]]), null)).toEqual({
      coverage: "ad_hoc",
      lessonsRemaining: null,
    });
  });
});
