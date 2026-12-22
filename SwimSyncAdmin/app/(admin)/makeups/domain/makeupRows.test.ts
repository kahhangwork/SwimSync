import { describe, it, expect } from "vitest";
import {
  datesForClass,
  expiryWarningFor,
  homeClassOf,
  hostChoicesFor,
  toBookings,
  toEligible,
  toExtraMap,
  toLivePackages,
  toParentsOf,
} from "./makeupRows";
import type { ClassRow, EligibleKid, LivePackage } from "../types";


const GROUP = "cat-group";
const PRIVATE = "cat-private";
const classes: ClassRow[] = [
  { id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP },
  { id: "sat-b", title: "Sat B", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP },
  { id: "sun-a", title: "Sun A", day_of_week: "sunday", start_time: "09:00:00", category_id: GROUP },
  { id: "pvt", title: "Private", day_of_week: "monday", start_time: "09:00:00", category_id: PRIVATE },
];
const oneClassKid: EligibleKid = {
  id: "k1", full_name: "One", home_classes: [{ id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP }],
};
const twoClassKid: EligibleKid = {
  id: "k2", full_name: "Two",
  home_classes: [
    { id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP },
    { id: "pvt", title: "Private", day_of_week: "monday", start_time: "09:00:00", category_id: PRIVATE },
  ],
};

describe("toBookings", () => {
  it("marks by student+date, and falls back to — / '' for hidden embeds", () => {
    const books = [
      { id: "b1", class_id: "host", session_date: "2026-09-12", student_id: "s1", students: { full_name: "Ann", date_of_birth: "2019-02-03" }, classes: { title: "Sat B", colour: "rose" } },
      { id: "b2", session_date: "2026-09-19", student_id: null, students: null, classes: null },
    ] as any;
    const att = [{ student_id: "s1", lesson_sessions: { session_date: "2026-09-12" } }];
    expect(toBookings(books, att)).toEqual([
      { id: "b1", class_id: "host", session_date: "2026-09-12", student_id: "s1", student_name: "Ann", date_of_birth: "2019-02-03", class_title: "Sat B", class_colour: "rose", marked: true },
      { id: "b2", class_id: "", session_date: "2026-09-19", student_id: "", student_name: "—", class_title: "—", marked: false },
    ]);
    expect(toBookings(null, null)).toEqual([]);
  });
});

describe("toEligible", () => {
  it("keeps ACTIVE children with at least one ACTIVE enrolment, listing every class", () => {
    const kids = [
      { id: "a", full_name: "Active", is_active: true, student_class_enrolments: [
        { is_active: true, classes: { id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP } },
        { is_active: false, classes: { id: "sun-a", title: "Sun A", day_of_week: "sunday", start_time: "09:00:00", category_id: GROUP } },
        { is_active: true, classes: null },
      ] },
      { id: "b", full_name: "Inactive", is_active: false, student_class_enrolments: [
        { is_active: true, classes: { id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP } },
      ] },
      { id: "c", full_name: "Unenrolled", is_active: true, student_class_enrolments: null },
    ] as any;
    expect(toEligible(kids)).toEqual([
      { id: "a", full_name: "Active", home_classes: [{ id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP }] },
    ]);
  });
});

describe("toExtraMap / toParentsOf / toLivePackages", () => {
  it("groups off-schedule dates by class", () => {
    const m = toExtraMap([
      { class_id: "sat-a", session_date: "2026-09-30" },
      { class_id: "sat-a", session_date: "2026-10-01" },
    ]);
    expect(m.get("sat-a")).toEqual(["2026-09-30", "2026-10-01"]);
    expect(toExtraMap(null).size).toBe(0);
  });

  it("groups parents by student", () => {
    expect(toParentsOf([
      { student_id: "k1", parent_id: "p1" },
      { student_id: "k1", parent_id: "p2" },
    ]).get("k1")).toEqual(["p1", "p2"]);
  });

  it("drops packages expired before today (string compare), defaults the rest", () => {
    expect(toLivePackages([
      { parent_package_id: "a", parent_id: "p1", category_id: null, expires_on: "2026-09-18", live_lessons_remaining: "3" },
      { parent_id: "p1", category_id: GROUP, expires_on: "2026-09-17", live_lessons_remaining: 5 },
      { parent_id: "p2", expires_on: null },
    ] as any, "2026-09-18", new Map([["a", { student_id: null, start_date: "2026-08-01" }]]))).toEqual([
      { parent_id: "p1", student_id: null, start_date: "2026-08-01", category_id: null, expires_on: "2026-09-18", live_lessons_remaining: 3 },
    ]);
  });
});

describe("homeClassOf", () => {
  it("auto-picks a single-class child's home; asks a multi-class child", () => {
    expect(homeClassOf(oneClassKid, "")?.id).toBe("sat-a");
    expect(homeClassOf(twoClassKid, "")).toBeUndefined();
    expect(homeClassOf(twoClassKid, "pvt")?.id).toBe("pvt");
    expect(homeClassOf(undefined, "")).toBeUndefined();
  });
});

describe("hostChoicesFor", () => {
  it("same category as the CHOSEN home, minus EVERY class the child is in", () => {
    expect(hostChoicesFor(oneClassKid, oneClassKid.home_classes[0], classes).map((c) => c.id))
      .toEqual(["sat-b", "sun-a"]);
    expect(hostChoicesFor(twoClassKid, twoClassKid.home_classes[0], classes).map((c) => c.id))
      .toEqual(["sat-b", "sun-a"]);
    expect(hostChoicesFor(twoClassKid, twoClassKid.home_classes[1], classes)).toEqual([]);
    expect(hostChoicesFor(twoClassKid, undefined, classes)).toEqual([]);
    const sameCategoryKid: EligibleKid = {
      id: "k3", full_name: "Three",
      home_classes: [
        { id: "sat-a", title: "Sat A", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP },
        { id: "sat-b", title: "Sat B", day_of_week: "saturday", start_time: "09:00:00", category_id: GROUP },
      ],
    };
    expect(hostChoicesFor(sameCategoryKid, sameCategoryKid.home_classes[0], classes).map((c) => c.id))
      .toEqual(["sun-a"]);
  });
});

describe("datesForClass", () => {
  it("weekday pattern from 21 days back to 70 ahead, plus off-schedule extras, sorted and deduped", () => {
    const extras = new Map([["sat-b", ["2026-09-30", "2026-09-19"]]]);
    const dates = datesForClass(classes, extras, "sat-b", "2026-09-18");
    expect(dates[0]).toBe("2026-08-29");
    expect(dates.at(-1)).toBe("2026-11-21");
    expect(dates).toContain("2026-09-30");
    expect(dates.filter((d) => d === "2026-09-19")).toHaveLength(1);
    expect([...dates].sort()).toEqual(dates);
    expect(datesForClass(classes, extras, "nope", "2026-09-18")).toEqual([]);
  });
});

it("refuses a balance whose package terms are missing, instead of guessing who it covers", () => {
  const rows = [{ parent_package_id: "new", parent_id: "p1", expires_on: null, live_lessons_remaining: 2 }] as any;
  expect(() => toLivePackages(rows, "2026-09-18", new Map())).toThrow();
});

describe("packages with no end date", () => {
  const parentsOf = new Map([["k1", ["p1"]]]);
  const live = (rows: object[]) => toLivePackages(
    rows.map((r, i) => ({ parent_package_id: String(i), parent_id: "p1", category_id: GROUP, live_lessons_remaining: 2, ...r })) as any, "2026-09-18",
    new Map(rows.map((r, i) => [String(i), { student_id: null, start_date: "2026-08-01", ...r }])));
  const warning = (rows: object[]) =>
    expiryWarningFor(oneClassKid, "2026-10-10", parentsOf, live(rows), oneClassKid.home_classes[0]);

  it("cover any date, even beside a dated one that ends first", () => {
    expect(warning([{ expires_on: null }])).toBeNull();
    expect(warning([{ expires_on: "2026-10-01" }, { expires_on: null }])).toBeNull();
  });

  it("cover nothing before they start", () => {
    expect(warning([{ expires_on: "2026-10-01" }, { expires_on: null, start_date: "2026-10-15" }])).toContain("Thu, 1 Oct");
    expect(warning([{ expires_on: "2026-10-01" }, { expires_on: "2026-12-31", start_date: "2026-10-15" }])).toContain("Thu, 1 Oct");
    expect(warning([{ expires_on: "2026-10-01" }, { expires_on: null, start_date: "2026-10-10" }])).toBeNull();
  });

  it("stop covering once used up", () => {
    expect(warning([{ expires_on: "2026-10-01" }, { expires_on: null, live_lessons_remaining: 0 }])).toContain("Thu, 1 Oct");
  });
});

describe("expiryWarningFor", () => {
  const parentsOf = new Map([["k1", ["p1"]]]);
  const home = oneClassKid.home_classes[0];
  const pkgs = (expires_on: string, category_id: string | null = GROUP): LivePackage[] => [
    { parent_id: "p1", student_id: null, category_id, expires_on, live_lessons_remaining: 2, start_date: "2026-08-01" },
  ];

  it("warns only when EVERY same-category family package expires before the lesson", () => {
    expect(expiryWarningFor(oneClassKid, "2026-10-10", parentsOf, pkgs("2026-10-01"), home)).toBe(
      "The family's package expires Thu, 1 Oct — this lesson is after that, so it will bill at the class rate instead."
    );
    expect(expiryWarningFor(oneClassKid, "2026-09-25", parentsOf, pkgs("2026-10-01"), home)).toBeNull();
  });

  it("an any-category package counts; another category's does not", () => {
    expect(expiryWarningFor(oneClassKid, "2026-10-10", parentsOf, pkgs("2026-10-01", null), home)).not.toBeNull();
    expect(expiryWarningFor(oneClassKid, "2026-10-10", parentsOf, pkgs("2026-10-01", PRIVATE), home)).toBeNull();
  });

  it("a sibling's one-child package never warns; the child's own does", () => {
    const ava = { ...oneClassKid, id: "kAva" };
    const avasOwn: LivePackage[] = [
      { parent_id: "p1", student_id: "kAva", category_id: GROUP, expires_on: "2026-10-01", live_lessons_remaining: 2, start_date: "2026-08-01" },
    ];
    const both = new Map([["k1", ["p1"]], ["kAva", ["p1"]]]);
    expect(expiryWarningFor(oneClassKid, "2026-10-10", both, pkgs("2026-10-01"), home)).not.toBeNull();
    expect(expiryWarningFor(oneClassKid, "2026-10-10", both, avasOwn, home)).toBeNull();
    expect(expiryWarningFor(ava, "2026-10-10", both, avasOwn, home)).toBe(
      "The family's package expires Thu, 1 Oct — this lesson is after that, so it will bill at the class rate instead."
    );
  });

  it("toLivePackages marks a one-child package with its child, others shared", () => {
    const rows = [
      { parent_package_id: "own", parent_id: "p1", category_id: null, expires_on: "2026-12-01", live_lessons_remaining: 3 },
      { parent_package_id: "fam", parent_id: "p1", category_id: null, expires_on: "2026-12-01", live_lessons_remaining: 3 },
    ] as unknown as Parameters<typeof toLivePackages>[0];
    const out = toLivePackages(rows, "2026-10-10", new Map([["own", { student_id: "kAva", start_date: "2026-08-01" }], ["fam", { student_id: null, start_date: "2026-08-01" }]]));
    expect(out.map((p) => p.student_id)).toEqual(["kAva", null]);
  });

  it("is silent with no child, no date, no parents, or no package", () => {
    expect(expiryWarningFor(undefined, "2026-10-10", parentsOf, pkgs("2026-10-01"), home)).toBeNull();
    expect(expiryWarningFor(oneClassKid, "", parentsOf, pkgs("2026-10-01"), home)).toBeNull();
    expect(expiryWarningFor(oneClassKid, "2026-10-10", new Map(), pkgs("2026-10-01"), home)).toBeNull();
    expect(expiryWarningFor(oneClassKid, "2026-10-10", parentsOf, [], home)).toBeNull();
  });
});

describe("two children with the same name", () => {
  const twin = (id: string, date_of_birth: string | null) => ({ id, full_name: "Ethan Tan", date_of_birth });

  it("are told apart in the picker, even when only one can be picked", () => {
    expect(toEligible([
      { ...twin("s1", "2019-02-03"), is_active: true, student_class_enrolments: [{ is_active: true, classes: { id: "c1", title: "Sat" } }] },
      { ...twin("s2", "2020-11-30"), is_active: true, student_class_enrolments: [] },
    ] as any).map(k => k.full_name)).toEqual(["Ethan Tan · born 3 Feb 2019"]);
  });
});
