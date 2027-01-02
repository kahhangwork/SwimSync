import { mergeRoster, RosterStudent } from "./attendanceRoster";

const enrolled: RosterStudent[] = [
  { id: "a", full_name: "Amy Enrolled" },
  { id: "b", full_name: "Ben Enrolled" },
];

describe("mergeRoster", () => {
  it("returns the enrolled students unchanged when nobody else is marked", () => {
    const out = mergeRoster(enrolled, []);
    expect(out.map((s) => s.id)).toEqual(["a", "b"]);
    expect(out.every((s) => s.attendedOnly === false)).toBe(true);
  });

  it("includes a student who has attendance but no active enrolment", () => {
    const out = mergeRoster(enrolled, [{ id: "z", full_name: "Zoe WalkIn" }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b", "z"]);
    expect(out.find((s) => s.id === "z")?.attendedOnly).toBe(true);
  });

  it("does not duplicate a student who is both enrolled and marked", () => {
    const out = mergeRoster(enrolled, [{ id: "a", full_name: "Amy Enrolled" }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b"]);
    expect(out.find((s) => s.id === "a")?.attendedOnly).toBe(false);
  });

  it("collapses repeated attendance rows for the same student", () => {
    const out = mergeRoster(enrolled, [
      { id: "z", full_name: "Zoe WalkIn" },
      { id: "z", full_name: "Zoe WalkIn" },
    ]);
    expect(out.filter((s) => s.id === "z")).toHaveLength(1);
  });

  it("orders the extras by name so the list is stable between loads", () => {
    const out = mergeRoster(enrolled, [
      { id: "y", full_name: "Yan WalkIn" },
      { id: "x", full_name: "Xena WalkIn" },
    ]);
    expect(out.map((s) => s.full_name)).toEqual([
      "Amy Enrolled",
      "Ben Enrolled",
      "Xena WalkIn",
      "Yan WalkIn",
    ]);
  });

  it("keeps the enrolled order rather than sorting the whole list", () => {
    const reversed: RosterStudent[] = [
      { id: "b", full_name: "Ben Enrolled" },
      { id: "a", full_name: "Amy Enrolled" },
    ];
    expect(mergeRoster(reversed, []).map((s) => s.id)).toEqual(["b", "a"]);
  });
});

describe("mergeRoster — trial bookings", () => {
  it("includes a child booked for a trial on this date", () => {
    const out = mergeRoster(enrolled, [], [{ id: "t", full_name: "Tara Trial" }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b", "t"]);
    expect(out.find((s) => s.id === "t")?.isTrial).toBe(true);
  });

  it("does not label an enrolled student as a trial", () => {
    const out = mergeRoster(enrolled, [], []);
    expect(out.every((s) => s.isTrial === false)).toBe(true);
  });

  it("shows a booked-and-marked child once, still flagged as a trial", () => {
    const out = mergeRoster(
      enrolled,
      [{ id: "t", full_name: "Tara Trial" }],
      [{ id: "t", full_name: "Tara Trial" }]
    );
    expect(out.filter((s) => s.id === "t")).toHaveLength(1);
    expect(out.find((s) => s.id === "t")?.isTrial).toBe(true);
  });

  it("distinguishes a since-removed student from a trial", () => {
    const out = mergeRoster(enrolled, [{ id: "z", full_name: "Zoe Gone" }], []);
    expect(out.find((s) => s.id === "z")?.attendedOnly).toBe(true);
    expect(out.find((s) => s.id === "z")?.isTrial).toBe(false);
  });
});

describe("mergeRoster — make-up bookings", () => {
  it("includes a child booked for a make-up on this date, flagged as one", () => {
    const out = mergeRoster(enrolled, [], [], [{ id: "m", full_name: "Mia Makeup" }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b", "m"]);
    const mia = out.find((s) => s.id === "m");
    expect(mia?.isMakeup).toBe(true);
    expect(mia?.isTrial).toBe(false);
    expect(mia?.attendedOnly).toBe(true);
  });

  it("does not label an enrolled student as a make-up", () => {
    const out = mergeRoster(enrolled, [], [], []);
    expect(out.every((s) => s.isMakeup === false)).toBe(true);
  });

  it("shows a booked-and-marked guest once, still flagged as a make-up", () => {
    const out = mergeRoster(
      enrolled,
      [{ id: "m", full_name: "Mia Makeup" }],
      [],
      [{ id: "m", full_name: "Mia Makeup" }]
    );
    expect(out.filter((s) => s.id === "m")).toHaveLength(1);
    expect(out.find((s) => s.id === "m")?.isMakeup).toBe(true);
  });

  it("lets a trial booking win the label if both somehow exist", () => {
    const out = mergeRoster(
      enrolled,
      [],
      [{ id: "w", full_name: "Weird Both" }],
      [{ id: "w", full_name: "Weird Both" }]
    );
    expect(out.filter((s) => s.id === "w")).toHaveLength(1);
    const w = out.find((s) => s.id === "w");
    expect(w?.isTrial).toBe(true);
    expect(w?.isMakeup).toBe(false);
  });
});

describe("mergeRoster — duplicate enrolment rows", () => {
  const twice: RosterStudent[] = [
    { id: "a", full_name: "Amy Enrolled" },
    { id: "b", full_name: "Ben Enrolled" },
    { id: "a", full_name: "Amy Enrolled" },
  ];

  it("lists a doubly-enrolled child exactly once", () => {
    expect(mergeRoster(twice, []).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("keeps the FIRST occurrence, so the caller's order survives", () => {
    const out = mergeRoster(twice, []);
    expect(out.map((s) => s.full_name)).toEqual(["Amy Enrolled", "Ben Enrolled"]);
    expect(out.every((s) => s.attendedOnly === false)).toBe(true);
  });

  it("still produces one row per student when they are also marked and booked", () => {
    const out = mergeRoster(
      twice,
      [{ id: "a", full_name: "Amy Enrolled" }],
      [{ id: "a", full_name: "Amy Enrolled" }]
    );
    expect(out.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("guarantees no id repeats, whatever the inputs overlap", () => {
    const out = mergeRoster(
      [...twice, { id: "b", full_name: "Ben Enrolled" }],
      [{ id: "z", full_name: "Zoe WalkIn" }, { id: "z", full_name: "Zoe WalkIn" }],
      [{ id: "z", full_name: "Zoe WalkIn" }]
    );
    const ids = out.map((s) => s.id);
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toEqual(["a", "b", "z"]);
  });
});
