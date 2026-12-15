import { checkMarkableDate, markableWindowStart } from "./attendanceWindow";

const SAT = "saturday" as const;

const base = {
  today: "2026-07-25",
  classDayOfWeek: SAT,
  classTitle: "Saturday Beginners",
  sessionExists: false,
};

describe("markableWindowStart", () => {
  it("is the 1st of last month with no server floor", () => {
    expect(markableWindowStart("2026-07-25")).toBe("2026-06-01");
  });

  it("rolls back across a year boundary", () => {
    expect(markableWindowStart("2026-01-10")).toBe("2025-12-01");
  });


  it("takes the business's floor when it reaches further back", () => {
    expect(markableWindowStart("2026-10-05", "2026-08-01")).toBe("2026-08-01");
  });

  it("IGNORES a server floor later than the calendar rule", () => {
    expect(markableWindowStart("2026-07-25", "2026-07-01")).toBe("2026-06-01");
  });

  it("falls back to the calendar rule on null (the fetch failed)", () => {
    expect(markableWindowStart("2026-07-25", null)).toBe("2026-06-01");
  });

  it("falls back to the calendar rule on undefined (not yet loaded)", () => {
    expect(markableWindowStart("2026-07-25", undefined)).toBe("2026-06-01");
  });
});

describe("checkMarkableDate", () => {
  it("allows a lesson on the class's own weekday inside the window", () => {
    expect(checkMarkableDate({ ...base, date: "2026-07-18" }).ok).toBe(true);
    expect(checkMarkableDate({ ...base, date: "2026-07-25" }).ok).toBe(true);
  });

  it("refuses a future lesson", () => {
    const out = checkMarkableDate({ ...base, date: "2026-08-01" });
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.title).toBe("That lesson hasn't happened yet");
  });

  it("refuses a lesson below the window floor", () => {
    const out = checkMarkableDate({ ...base, date: "2026-05-30" });
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.title).toBe("That lesson is closed");
    expect(out.ok === false && out.detail).toContain("2026-06-01");
  });

  it("allows the exact floor date", () => {
    expect(checkMarkableDate({ ...base, date: "2026-06-06" }).ok).toBe(true);
  });

  it("refuses a day the class does not run", () => {
    const out = checkMarkableDate({ ...base, date: "2026-07-24" });
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.title).toBe("That isn't a lesson day");
    expect(out.ok === false && out.detail).toContain("extra lesson");
  });

  it("allows a non-lesson day when the session already exists", () => {
    const out = checkMarkableDate({
      ...base,
      date: "2026-07-24",
      sessionExists: true,
    });
    expect(out.ok).toBe(true);
  });

  it("still refuses an out-of-window date even when the session exists", () => {
    const out = checkMarkableDate({
      ...base,
      date: "2026-03-14",
      sessionExists: true,
    });
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.title).toBe("That lesson is closed");
  });

  it("refuses a malformed date rather than passing it to the database", () => {
    const out = checkMarkableDate({ ...base, date: "not-a-date" });
    expect(out.ok).toBe(false);
  });


  it("allows a lesson the CALENDAR rule would close, when the business's floor is lower", () => {
    const out = checkMarkableDate({
      ...base,
      today: "2026-10-05",
      date: "2026-08-15",
      windowFloor: "2026-08-01",
    });
    expect(out.ok).toBe(true);
  });

  it("still refuses below the business's own floor, naming it", () => {
    const out = checkMarkableDate({
      ...base,
      today: "2026-10-05",
      date: "2026-07-18",
      windowFloor: "2026-08-01",
    });
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.detail).toContain("2026-08-01");
  });

  it("is never STRICTER than the calendar rule, whatever windowFloor says", () => {
    const out = checkMarkableDate({
      ...base,
      date: "2026-06-06",
      windowFloor: "2026-07-01",
    });
    expect(out.ok).toBe(true);
  });
});
